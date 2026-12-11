
const mongoose = require("mongoose");

const refundRequestSchema = new mongoose.Schema(
  {
    partnerId: {
      type: String,
      required: true,
    },

    transactionId: {
      type: String,
      required: true,
    },

    ticketId: {
      type: String,
      default: null,
    },

    workflowId: {
      type: String,
      default: null,
    },

    status: {
      type: String,
      enum: [
        "PROCESSING",
        "WAITING_APPROVAL",
        "APPROVED",
        "REJECTED",
        "COMPLETED",
        "FAILED",
      ],
      default: "PROCESSING",
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate refund requests for the same partner transaction
refundRequestSchema.index(
  {
    partnerId: 1,
    transactionId: 1,
  },
  {
    unique: true,
  }
);

const RefundRequest = mongoose.model(
  "RefundRequest",
  refundRequestSchema
);

module.exports = RefundRequest;
