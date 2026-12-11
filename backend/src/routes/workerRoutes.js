const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const supportWorker = require("../worker/supportWorker");

const {
  reserveIdempotencyKey,
  completeIdempotencyKey,
} = require("../services/idempotencyService");

// ==========================================
// AI WORKER CHAT ROUTE
// POST /api/worker/chat
// IDEMPOTENCY + DUPLICATE REQUEST PROTECTION
// ==========================================

router.post("/chat", authMiddleware, async (req, res) => {
  let idempotencyRecord = null;

  try {
    // 1. Validate message
    const { message, conversationId } = req.body || {};

    if (message === undefined || message === null) {
      return res.status(400).json({
        success: false,
        message: "Please provide a message.",
      });
    }

    if (typeof message !== "string") {
      return res.status(400).json({
        success: false,
        message: "Message must be a text string.",
      });
    }

    const trimmedMessage = message.trim();

    if (!trimmedMessage) {
      return res.status(400).json({
        success: false,
        message: "Message cannot be empty.",
      });
    }

    if (trimmedMessage.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Message is too long. Maximum 1000 characters allowed.",
      });
    }

    if (conversationId !== undefined && (typeof conversationId !== "string" || conversationId.length > 100 || !conversationId.trim())) {
      return res.status(400).json({
        success: false,
        message: "Invalid conversation ID.",
      });
    }

    // 2. Validate authenticated partner
    const partnerId = req.partner?.partnerId;

    if (!partnerId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized. Please log in again.",
      });
    }

    // 3. Get Idempotency-Key header
    const idempotencyKey = req.get("Idempotency-Key");

    if (
      typeof idempotencyKey !== "string" ||
      !/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid Idempotency-Key header is required.",
      });
    }

    // 4. Reserve idempotency key
    const reservation = await reserveIdempotencyKey({
      partnerId,
      idempotencyKey,
      request: {
        message: trimmedMessage,
        conversationId: conversationId || null,
      },
    });

    // 5. Different request with same key
    if (reservation.conflict) {
      return res.status(409).json({
        success: false,
        message: reservation.message,
      });
    }

    // 6. Same request is already processing
    if (reservation.processing) {
      return res.status(409).json({
        success: false,
        message: reservation.message,
      });
    }

    // 7. Return previously completed response
    if (reservation.replay) {
      return res
        .status(reservation.statusCode || 200)
        .json(reservation.response);
    }

    idempotencyRecord = reservation.record;

    // 8. Execute AI Support Worker
    const result = await supportWorker(
      trimmedMessage,
      partnerId,
      req.partner.role,
      conversationId || null
    );

    const statusCode =
      result.statusCode || (result.success ? 200 : 500);

    const { statusCode: _, ...response } = result;

    // 9. Save completed response
    await completeIdempotencyKey(
      idempotencyRecord._id,
      response,
      statusCode
    );

    // 10. Send response
    return res.status(statusCode).json(response);

  } catch (error) {
    console.error("Worker API Error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
});

module.exports = router;



