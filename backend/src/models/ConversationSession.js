const mongoose = require("mongoose");

const conversationSessionSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    partnerId: {
      type: String,
      required: true,
      index: true,
    },

    summary: {
      type: String,
      default: "",
    },

    memoryFacts: {
      type: [String],
      default: [],
    },

    status: {
      type: String,
      enum: ["ACTIVE", "ARCHIVED"],
      default: "ACTIVE",
    },

    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

conversationSessionSchema.index({
  partnerId: 1,
  lastActivityAt: -1,
});

module.exports = mongoose.model(
  "ConversationSession",
  conversationSessionSchema
);
