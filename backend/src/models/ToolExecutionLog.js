const mongoose = require("mongoose");

const toolExecutionLogSchema = new mongoose.Schema(
  {
    executionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    // Retry tracking
    attemptNumber: {
      type: Number,
      default: 1,
      min: 1,
    },

    parentExecutionId: {
      type: String,
      default: null,
      index: true,
    },

    // Tool information
    toolName: {
      type: String,
      required: true,
      index: true,
    },

    // Partner information
    partnerId: {
      type: String,
      required: true,
      index: true,
    },

    // User role tracking
    role: {
      type: String,
      enum: ["PARTNER", "ADMIN"],
      required: true,
    },

    // Execution status
    status: {
      type: String,
      enum: ["STARTED", "SUCCESS", "FAILED", "TIMED_OUT"],
      default: "STARTED",
      index: true,
    },

    // Redacted input data
    input: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // Redacted execution result
    result: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // Error information
    error: {
      type: String,
      default: null,
    },

    // Execution duration
    durationMs: {
      type: Number,
      default: null,
    },

    startedAt: {
      type: Date,
      default: Date.now,
    },

    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Partner execution history
toolExecutionLogSchema.index({
  partnerId: 1,
  createdAt: -1,
});

// Retry execution history
toolExecutionLogSchema.index({
  parentExecutionId: 1,
  attemptNumber: 1,
});

// Role-based execution history
toolExecutionLogSchema.index({
  role: 1,
  createdAt: -1,
});

const ToolExecutionLog = mongoose.model(
  "ToolExecutionLog",
  toolExecutionLogSchema
);

module.exports = ToolExecutionLog;