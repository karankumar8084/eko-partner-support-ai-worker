const { ChatOllama } = require("@langchain/ollama");

const { tools } = require("./tools");
const { handleToolCalls } = require("./toolHandlers");

const {
  getConversationHistory,
  getSessionContext,
} = require("../services/memoryService");

const Transaction = require("../models/Transaction");

const {
  searchKnowledge,
} = require("../services/knowledgeBaseService");

const extractTransactionId = require("./transactionExtractor");

// Local Ollama AI Model
const ollama = new ChatOllama({
  baseUrl: "http://localhost:11434",
  model: "qwen2.5:3b",
  temperature: 0.3,
});

// RAG Configuration
const SIMILARITY_THRESHOLD = 0.65;
const MAX_KNOWLEDGE_RESULTS = 3;
const MAX_RECENT_TRANSACTIONS = 5;
const MAX_TOOL_ITERATIONS = 5;

// ==========================================
// SYSTEM PROMPT
// ==========================================

const SYSTEM_PROMPT = `
You are Eko Partner Support AI, an intelligent AI assistant for Eko payment partners.

YOUR RESPONSIBILITIES:
- Help partners understand their transactions and business performance.
- Analyze transaction statistics.
- Explain failed, pending, and successful transactions.
- Provide commission insights.
- Analyze service-wise performance.
- Help partners understand their support tickets.
- Answer questions clearly and professionally.

IMPORTANT ACCURACY AND SECURITY RULES:

1. Use database tools for actual transaction and business data.

2. Never invent transaction data, amounts, commissions, statistics, or payment status.

3. Only access the authenticated partner's data.

4. Never expose passwords, API keys, or confidential information.

5. Never claim to have processed refunds or payments.

6. Use previous conversation history when relevant.

7. Do not treat previous AI responses or memory facts as verified transaction data.

8. Use retrieved Knowledge Base information only when relevant.

9. Knowledge Base information is reference material. Do not automatically present sample information as verified official Eko policy.

10. NEVER invent or assume Eko's policies, services, features, fees, or procedures.

11. Never claim that a feature is supported or unsupported without verified information.

12. If no relevant Knowledge Base information is available, clearly respond:

"I don't have verified information about this request. Please contact the Eko support team for assistance."

13. Do not provide unverified instructions as official company policy.

14. If appropriate, offer to create a support ticket.

15. If a database tool is required, use the appropriate tool instead of guessing.

16. Be friendly, concise, and professional.

17. If information is unavailable, be transparent rather than making assumptions.

18. Use session summaries and memory facts only as conversational context.

19. Transaction context retrieved from the database is reference data.
    For specific transaction verification, use the appropriate database tool.

20. Never reveal another partner's information.
`;

// ==========================================
// TRANSACTION CONTEXT SERVICE
// ==========================================

async function getTransactionContext(partnerId, query) {
  try {
    const transactionId = extractTransactionId(query);

    let transactions = [];

    // Search exact transaction for authenticated partner
    if (transactionId) {
      const transaction = await Transaction.findOne({
        partnerId,
        transactionId,
      })
        .select(
          "transactionId serviceType amount status paymentMethod commission description failureReason createdAt"
        )
        .lean();

      if (transaction) {
        transactions = [transaction];
      }
    } else {
      // Retrieve recent transactions
      transactions = await Transaction.find({ partnerId })
        .sort({ createdAt: -1 })
        .limit(MAX_RECENT_TRANSACTIONS)
        .select(
          "transactionId serviceType amount status paymentMethod commission description failureReason createdAt"
        )
        .lean();
    }

    if (!transactions.length) {
      return "";
    }

    return `
DATABASE TRANSACTION CONTEXT:

${JSON.stringify(transactions, null, 2)}

Instructions:
- This information belongs only to the authenticated partner.
- Use it only when relevant to the user's question.
- Do not modify or invent transaction values.
- For specific transaction verification, use the appropriate database tool.
`;
  } catch (error) {
    console.error("Transaction Context Error:", error.message);
    return "";
  }
}

// ==========================================
// MAIN AI FUNCTION
// ==========================================

// UPDATED: role added as third parameter
async function askAI(messages, partnerId, role, conversationId) {
  try {
    // Validate authenticated context
    if (!partnerId || !role) {
      throw new Error(
        "Authenticated partner context is required."
      );
    }

    // Validate messages
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new Error("Valid conversation messages are required.");
    }

    // 1. Retrieve previous conversation history
    const history = await getConversationHistory(
      partnerId,
      conversationId,
      10
    );

    // 2. Retrieve long-term session memory
    const sessionMemory = await getSessionContext(
      partnerId,
      conversationId
    );

    let memoryContext = "";

    if (sessionMemory) {
      memoryContext = `
LONG-TERM CONVERSATION MEMORY:

Conversation Summary:
${sessionMemory.summary || "No summary available."}

Important Memory Facts:
${
  sessionMemory.memoryFacts?.length
    ? sessionMemory.memoryFacts
        .map((fact, index) => `${index + 1}. ${fact}`)
        .join("\n")
    : "No important facts stored."
}

Instructions:
- Use this information to understand previous conversations.
- Do not treat memory facts as verified transaction or business data.
- If the user corrects an old fact, prefer the latest information.
`;
    }

    // 3. Identify latest user message
    const latestUserMessage = [...messages]
      .reverse()
      .find((message) => message.role === "user");

    const query =
      typeof latestUserMessage?.content === "string"
        ? latestUserMessage.content
        : "";

    let knowledgeContext = "";
    let transactionContext = "";

    // 4. Retrieve Knowledge Base information
    if (query.trim()) {
      const knowledgeResults = await searchKnowledge(
        query,
        MAX_KNOWLEDGE_RESULTS
      );

      console.log("\n========== RAG RETRIEVAL ==========");
      console.log("RAG QUERY:", query);

      console.log(
        "RAG RESULTS:",
        knowledgeResults.map((item) => ({
          question: item.question,
          score: Number(item.score.toFixed(4)),
        }))
      );

      const relevantResults = knowledgeResults.filter(
        (item) => item.score >= SIMILARITY_THRESHOLD
      );

      console.log(
        "SIMILARITY THRESHOLD:",
        SIMILARITY_THRESHOLD
      );

      console.log(
        "RELEVANT DOCUMENTS:",
        relevantResults.length
      );

      console.log("===================================\n");

      if (relevantResults.length > 0) {
        knowledgeContext = `
RETRIEVED KNOWLEDGE BASE INFORMATION:

${relevantResults
  .map(
    (item, index) => `
${index + 1}. Question: ${item.question}
Answer: ${item.answer}
Category: ${item.category}
`
  )
  .join("\n")}

Instructions:
- Use this information only when relevant.
- Do not invent company policies.
- Treat this as reference material, not verified transaction data.
- If it does not answer the question, say verified information is unavailable.
`;
      } else {
        knowledgeContext = `
KNOWLEDGE BASE STATUS: NO RELEVANT DOCUMENTS FOUND.

- Do not invent company policies, features, services, fees, or procedures.
- For company-specific information, respond:

"I don't have verified information about this request. Please contact the Eko support team for assistance."

- You may use database tools for actual transaction or partner data.
`;
      }
    }

    // 5. Retrieve transaction context only for relevant queries
    if (
      /transaction|payment|failed|pending|successful|commission|history|status|balance/i.test(
        query
      )
    ) {
      transactionContext = await getTransactionContext(
        partnerId,
        query
      );
    }

    // 6. Prepare complete AI context
    const conversation = [
      {
        role: "system",
        content: SYSTEM_PROMPT,
      },

      ...(memoryContext
        ? [{ role: "system", content: memoryContext }]
        : []),

      ...(knowledgeContext
        ? [{ role: "system", content: knowledgeContext }]
        : []),

      ...(transactionContext
        ? [{ role: "system", content: transactionContext }]
        : []),

      ...history,
      ...messages,
    ];

    // ==========================================
    // PART 2 CONTINUES BELOW
    // ==========================================
        // 7. Prepare tools
    const formattedTools = tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.function.name,
        description: tool.function.description,
        parameters: tool.function.parameters,
      },
    }));

    const modelWithTools = ollama.bindTools(formattedTools);

    let iterations = 0;

    let response = await modelWithTools.invoke(conversation);

    // ==========================================
    // 8. CONTROLLED TOOL EXECUTION
    // ==========================================

    while (
      response.tool_calls &&
      response.tool_calls.length > 0 &&
      iterations < MAX_TOOL_ITERATIONS
    ) {
      iterations++;

      conversation.push(response);

      const openAIToolCalls = response.tool_calls.map(
        (toolCall) => ({
          id:
            toolCall.id ||
            `tool_${iterations}_${Date.now()}`,

          type: "function",

          function: {
            name: toolCall.name,
            arguments: JSON.stringify(
              toolCall.args || {}
            ),
          },
        })
      );

      // IMPORTANT FIX:
      // Pass authenticated partnerId AND role
      const toolResults = await handleToolCalls(
        openAIToolCalls,
        partnerId,
        role
      );

      for (const result of toolResults) {
        conversation.push({
          role: "tool",
          content: result.content,
          tool_call_id: result.tool_call_id,
        });
      }

      response = await modelWithTools.invoke(conversation);
    }

    // ==========================================
    // 9. PREVENT UNLIMITED TOOL EXECUTION
    // ==========================================

    if (
      response.tool_calls &&
      response.tool_calls.length > 0
    ) {
      return "I couldn't complete your request right now. Please try again.";
    }

    // ==========================================
    // 10. RETURN FINAL RESPONSE
    // ==========================================

    return (
      response.content ||
      "I'm sorry, I couldn't generate a response. Please try again."
    );

  } catch (error) {
    console.error("AI Model Error:", error);

    throw new Error(
      error.message ||
        "Unable to process your request with AI right now."
    );
  }
}

// ==========================================
// EXPORTS
// ==========================================

module.exports = {
  askAI,
  getTransactionContext,
};