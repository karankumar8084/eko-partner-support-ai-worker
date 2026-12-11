const {
  saveMessage,
  getOrCreateSession,
  updateSessionMemory,
} = require("../services/memoryService");

const Workflow = require("../models/Workflow");

const classifyIntent = require("./intentClassifier");
const extractTransactionId = require("./transactionExtractor");
const generateResponse = require("./responseGenerator");

const { askAI } = require("./aiModel");
const { executeTool } = require("../tools/toolExecutor");

// ==========================================
// SUPPORT WORKER
// ==========================================

const supportWorker = async (
  message,
  partnerId,
  role,
  conversationId = null
) => {
  try {
    // 1. Validate message
    if (
      !message ||
      typeof message !== "string" ||
      !message.trim()
    ) {
      return {
        success: false,
        statusCode: 400,
        message: "Please provide a valid support message.",
      };
    }

    // 2. Validate authentication
    if (!partnerId || typeof partnerId !== "string") {
      return {
        success: false,
        statusCode: 401,
        message: "Authentication required. Please log in again.",
      };
    }

    // 3. Validate role
    if (!role || typeof role !== "string") {
      return {
        success: false,
        statusCode: 401,
        message: "Authenticated user role is required.",
      };
    }

    const session = await getOrCreateSession(
      partnerId,
      conversationId
    );

    conversationId = session.conversationId;

    const cleanMessage = message.trim();
    const intent = classifyIntent(cleanMessage);

    console.log(
      "DEBUG INTENT:",
      intent,
      "| MESSAGE:",
      cleanMessage
    );

    const transactionId = extractTransactionId(cleanMessage);

    // ==========================================
    // SAVE CONVERSATION + UPDATE MEMORY
    // ==========================================

    const respond = async (payload) => {
      if (payload.response) {
        await saveMessage(
          partnerId,
          conversationId,
          "user",
          cleanMessage,
          intent
        );

        await saveMessage(
          partnerId,
          conversationId,
          "assistant",
          payload.response,
          intent
        );

        await updateSessionMemory(
          partnerId,
          conversationId
        );
      }

      return {
        ...payload,
        conversationId,
      };
    };

    // Authenticated context
    const toolContext = {
      partnerId,
      role,
    };

    // ==========================================
    // 4. TRANSACTION QUERY
    // ==========================================

    if (intent === "TRANSACTION_QUERY") {
      if (transactionId) {
        const toolResult = await executeTool(
          "verify_transaction",
          { transactionId },
          toolContext
        );

        if (!toolResult.success) {
          return await respond({
            success: false,
            statusCode: 404,
            intent,
            transactionId,
            response:
              "I could not find this transaction. Please verify the transaction ID and try again.",
          });
        }

        const response = generateResponse(
          toolResult.result
        );

        return await respond({
          success: true,
          intent,
          transactionId,
          response,
        });
      }

      // FIX: Pass authenticated role to askAI
      const aiResponse = await askAI(
        [{ role: "user", content: cleanMessage }],
        partnerId,
        role,
        conversationId
      );

      return await respond({
        success: true,
        intent,
        response: aiResponse,
      });
    }

    // ==========================================
    // 5. REFUND STATUS QUERY
    // ==========================================

    if (intent === "REFUND_STATUS_QUERY") {
      if (!transactionId) {
        return await respond({
          success: true,
          intent,
          response:
            "Please provide your transaction ID so I can check your refund status.",
        });
      }

      const refundWorkflow = await Workflow.findOne({
        partnerId,
        type: "REFUND_REQUEST",
        $or: [
          { transactionId },
          { "input.transactionId": transactionId },
        ],
      }).sort({ createdAt: -1 });

      if (!refundWorkflow) {
        return await respond({
          success: true,
          intent,
          transactionId,
          response:
            "No refund request was found for this transaction. You can submit a new refund request if required.",
        });
      }

      const statusMessages = {
        PENDING:
          "Your refund request is pending processing.",

        RUNNING:
          "Your refund request is currently being processed.",

        WAITING_APPROVAL:
          "Your refund request is waiting for admin approval. No actual refund has been initiated.",

        COMPLETED:
          "Your refund workflow has been completed successfully. Please note that this workflow uses refund simulation; actual money transfer has not been initiated.",

        FAILED:
          "Your refund workflow has failed. Our support team may need to investigate.",

        CANCELLED:
          "Your refund request was rejected or cancelled.",
      };

      return await respond({
        success: true,
        intent,
        transactionId,
        workflowId: refundWorkflow.workflowId,
        workflowStatus: refundWorkflow.status,
        ticketId: refundWorkflow.input?.ticketId || null,
        response:
          statusMessages[refundWorkflow.status] ||
          `Your refund request currently has status: ${refundWorkflow.status}.`,
      });
    }

    // ==========================================
    // 6. REFUND QUERY WITH DUPLICATE PROTECTION
    // ==========================================

    if (intent === "REFUND_QUERY") {
      if (!transactionId) {
        return await respond({
          success: true,
          intent,
          response:
            "Please provide your transaction ID so I can help with your refund request (example: TXN4002).",
        });
      }

      // STEP 1: Verify transaction
      const verificationResult = await executeTool(
        "verify_transaction",
        { transactionId },
        toolContext
      );

      if (!verificationResult.success) {
        return await respond({
          success: false,
          statusCode: 404,
          intent,
          transactionId,
          response:
            "I could not find this transaction. Please verify the transaction ID and try again.",
        });
      }

      const transaction = verificationResult.result;

      // STEP 2: Check existing active refund workflow
      const existingWorkflow = await Workflow.findOne({
        partnerId,
        type: "REFUND_REQUEST",
        status: {
          $in: [
            "PENDING",
            "RUNNING",
            "WAITING_APPROVAL",
            "FAILED",
          ],
        },
        $or: [
          { transactionId },
          { "input.transactionId": transactionId },
        ],
      }).sort({ createdAt: -1 });

      // Prevent duplicate refund requests
      if (existingWorkflow) {
        return await respond({
          success: true,
          intent,
          transactionId,
          ticketId: existingWorkflow.input?.ticketId || null,
          workflowId: existingWorkflow.workflowId,
          workflowStatus: existingWorkflow.status,
          duplicate: true,
          response:
            "A refund request for this transaction already exists. Your existing request is being processed. No new ticket or workflow has been created.",
        });
      }

      // STEP 3: Create refund support ticket
      const ticketResult = await executeTool(
        "create_support_ticket",
        {
          transactionId,
          category: "REFUND_QUERY",
          description: cleanMessage,
        },
        toolContext
      );

      if (!ticketResult.success) {
        return await respond({
          success: false,
          statusCode: 400,
          intent,
          transactionId,
          response:
            "Your transaction was verified, but I could not create the refund support ticket. Please try again.",
        });
      }

      const ticket = ticketResult.result;

      // STEP 4: Create refund workflow
      const workflowResult = await executeTool(
        "create_refund_workflow",
        {
          transactionId,
          amount: transaction.amount,
          ticketId: ticket.ticketId,
        },
        toolContext
      );

      if (!workflowResult.success) {
        return await respond({
          success: false,
          statusCode: 400,
          intent,
          transactionId,
          ticketId: ticket.ticketId,
          ticketStatus: ticket.status,
          response:
            "Your transaction was verified and a support ticket was created, but the refund workflow could not be started. Our support team can review your ticket.",
        });
      }

      const workflow = workflowResult.result;

      return await respond({
        success: workflow.success,
        intent,
        transactionId,
        ticketId: workflow.ticketId || ticket.ticketId,
        ticketStatus: ticket.status,
        workflowId: workflow.workflowId,
        workflowStatus: workflow.status,
        duplicate: workflow.duplicate || false,
        response:
          workflow.status === "WAITING_APPROVAL"
            ? "Your refund request has been recorded and the transaction has been verified. It is now waiting for admin approval. No actual refund has been initiated."
            : workflow.message,
      });
    }
        // ==========================================
    // 7. COMPLAINT
    // ==========================================

    if (intent === "COMPLAINT") {
      const ticketResult = await executeTool(
        "create_support_ticket",
        {
          transactionId: transactionId || null,
          category: "COMPLAINT",
          description: cleanMessage,
        },
        toolContext
      );

      if (!ticketResult.success) {
        return await respond({
          success: false,
          statusCode: 404,
          intent,
          response:
            "I could not create your complaint ticket. Please verify your transaction ID, if provided, and try again.",
        });
      }

      const ticket = ticketResult.result;

      return await respond({
        success: true,
        intent,
        transactionId: transactionId || null,
        ticketId: ticket.ticketId,
        ticketStatus: ticket.status,
        response:
          "We understand your concern. Your complaint has been recorded for support team review.",
      });
    }

    // ==========================================
    // 8. HUMAN SUPPORT
    // ==========================================

    if (intent === "HUMAN_SUPPORT") {
      const ticketResult = await executeTool(
        "create_support_ticket",
        {
          transactionId: transactionId || null,
          category: "HUMAN_SUPPORT",
          description: cleanMessage,
        },
        toolContext
      );

      if (!ticketResult.success) {
        return await respond({
          success: false,
          statusCode: transactionId ? 404 : 400,
          intent,
          response:
            "I could not create your support ticket. Please verify your transaction ID, if provided, and try again.",
        });
      }

      const ticket = ticketResult.result;

      return await respond({
        success: true,
        intent,
        transactionId: transactionId || null,
        ticketId: ticket.ticketId,
        ticketStatus: ticket.status,
        response:
          "Your request has been recorded. Our human support team can review it.",
      });
    }

    // ==========================================
    // 9. GENERAL AI ASSISTANT
    // ==========================================

    // FIX: Pass authenticated role to askAI
    const aiResponse = await askAI(
      [{ role: "user", content: cleanMessage }],
      partnerId,
      role,
      conversationId
    );

    return await respond({
      success: true,
      intent: "AI_ASSISTANT",
      response: aiResponse,
    });

  } catch (error) {
    console.error(
      "Support Worker Error:",
      error.message
    );

    return {
      success: false,
      statusCode: 500,
      response:
        "We are temporarily unable to process your request. Please try again later or contact human support.",
    };
  }
};

// ==========================================
// EXPORT
// ==========================================

module.exports = supportWorker;