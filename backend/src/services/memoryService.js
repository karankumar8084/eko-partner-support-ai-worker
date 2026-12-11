const { randomUUID } = require("crypto");
const { ChatOllama } = require("@langchain/ollama");

const Conversation = require("../models/Conversation");
const ConversationSession = require("../models/ConversationSession");

const ollama = new ChatOllama({
  baseUrl: "http://localhost:11434",
  model: "qwen2.5:3b",
  temperature: 0.1,
});

const getOrCreateSession = async (partnerId, conversationId = null) => {
  if (!partnerId) {
    throw new Error("Partner ID is required.");
  }

  if (conversationId) {
    const existingSession = await ConversationSession.findOne({
      conversationId,
      partnerId,
    });

    if (!existingSession) {
      throw new Error("Conversation not found or access denied.");
    }

    return existingSession;
  }

  return ConversationSession.create({
    conversationId: randomUUID(),
    partnerId,
    status: "ACTIVE",
    lastActivityAt: new Date(),
  });
};

const saveMessage = async (
  partnerId,
  conversationId,
  role,
  message,
  intent = "GENERAL"
) => {
  if (!["user", "assistant"].includes(role)) {
    throw new Error("Invalid conversation role.");
  }

  const session = await getOrCreateSession(partnerId, conversationId);

  const savedMessage = await Conversation.create({
    partnerId,
    conversationId: session.conversationId,
    role,
    message,
    intent,
  });

  await ConversationSession.updateOne(
    { conversationId: session.conversationId, partnerId },
    {
      $set: {
        lastActivityAt: new Date(),
        status: "ACTIVE",
      },
    }
  );

  return savedMessage;
};

const getConversationHistory = async (
  partnerId,
  conversationId,
  limit = 10
) => {
  if (!conversationId) return [];

  const history = await Conversation.find({
    partnerId,
    conversationId,
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return history.reverse().map((item) => ({
    role: item.role,
    content: item.message,
  }));
};

// Generate persistent summary and long-term memory facts
const updateSessionMemory = async (partnerId, conversationId) => {
  try {
    const session = await ConversationSession.findOne({
      partnerId,
      conversationId,
    });

    if (!session) return;

    const messages = await Conversation.find({
      partnerId,
      conversationId,
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    if (messages.length < 4) return;

    const conversationText = messages
      .reverse()
      .map((item) => `${item.role}: ${item.message}`)
      .join("\n");

    const prompt = `
Analyze this partner support conversation.

Existing summary:
${session.summary || "None"}

Existing memory facts:
${JSON.stringify(session.memoryFacts || [])}

Conversation:
${conversationText}

Return ONLY valid JSON in this format:
{
  "summary": "A concise summary of the conversation",
  "memoryFacts": ["Important factual details explicitly stated by the user"]
}

Rules:
- Preserve useful context from the existing summary.
- Extract only facts explicitly supported by the conversation.
- Never invent transaction details or personal information.
- Do not store passwords, API keys, or secrets.
- Keep maximum 20 useful memory facts.
`;

    const response = await ollama.invoke([
      { role: "user", content: prompt },
    ]);

    const rawContent =
      typeof response.content === "string"
        ? response.content
        : "";

    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      console.warn("Memory update skipped: invalid AI output.");
      return;
    }

    const memory = JSON.parse(jsonMatch[0]);

    if (
      typeof memory.summary !== "string" ||
      !Array.isArray(memory.memoryFacts)
    ) {
      console.warn("Memory update skipped: invalid memory structure.");
      return;
    }

    await ConversationSession.updateOne(
      { partnerId, conversationId },
      {
        $set: {
          summary: memory.summary.slice(0, 3000),
          memoryFacts: memory.memoryFacts
            .filter((fact) => typeof fact === "string")
            .slice(0, 20),
          lastActivityAt: new Date(),
        },
      }
    );

    console.log("SESSION MEMORY UPDATED:", conversationId);
  } catch (error) {
    // Memory failure must not break the support response.
    console.error("Session Memory Update Error:", error.message);
  }
};

// Retrieve persistent context for the AI
const getSessionContext = async (partnerId, conversationId) => {
  const session = await ConversationSession.findOne({
    partnerId,
    conversationId,
  }).lean();

  if (!session) return null;

  return {
    summary: session.summary || "",
    memoryFacts: session.memoryFacts || [],
  };
};

module.exports = {
  getOrCreateSession,
  saveMessage,
  getConversationHistory,
  updateSessionMemory,
  getSessionContext,
};