const mongoose = require("mongoose");

const idempotencySchema = new mongoose.Schema(
  {
    partnerId: {
      type: String,
      required: true,
    },

    idempotencyKey: {
      type: String,
      required: true,
    },

    requestHash: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: ["PROCESSING", "COMPLETED"],
      default: "PROCESSING",
    },

    response: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    statusCode: {
      type: Number,
      default: null,
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate requests for the same partner and key
idempotencySchema.index(
  { partnerId: 1, idempotencyKey: 1 },
  { unique: true }
);

// Automatically expire old records
idempotencySchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports = mongoose.model(
  "IdempotencyRecord",
  idempotencySchema
);
