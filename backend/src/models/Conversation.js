const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      index: true,
    },

    partnerId: {
      type: String,
      required: true,
      index: true,
    },

    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },

    message: {
      type: String,
      required: true,
    },

    intent: {
      type: String,
      default: "GENERAL",
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index({
  partnerId: 1,
  conversationId: 1,
  createdAt: -1,
});

module.exports = mongoose.model(
  "Conversation",
  conversationSchema
);
