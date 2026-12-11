const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

// ==========================================
// INDIVIDUAL WORKFLOW STEP SCHEMA
// ==========================================

const workflowStepSchema = new mongoose.Schema(
  {
    stepId: {
      type: String,
      required: true,
    },

    name: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: ["PENDING", "RUNNING", "COMPLETED", "FAILED", "SKIPPED"],
      default: "PENDING",
    },

    input: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    output: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    error: {
      type: String,
      default: null,
    },

    attempts: {
      type: Number,
      default: 0,
    },

    startedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

// ==========================================
// WORKFLOW AUDIT LOG SCHEMA
// ==========================================

const workflowAuditSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      default: () => randomUUID(),
    },

    event: {
      type: String,
      required: true,
      enum: [
        "WORKFLOW_CREATED",
        "WORKFLOW_STARTED",
        "STEP_STARTED",
        "STEP_COMPLETED",
        "STEP_FAILED",
        "APPROVAL_REQUESTED",
        "APPROVAL_GRANTED",
        "APPROVAL_REJECTED",
        "WORKFLOW_RESUMED",
        "WORKFLOW_FAILED",
        "WORKFLOW_COMPLETED",
        "WORKFLOW_CANCELLED",
      ],
    },

    action: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: ["SUCCESS", "FAILED", "PENDING", "INFO"],
      default: "INFO",
    },

    actor: {
      type: String,
      default: "SYSTEM",
    },

    details: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    error: {
      type: String,
      default: null,
    },

    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

// ==========================================
// MAIN WORKFLOW SCHEMA
// ==========================================

const workflowSchema = new mongoose.Schema(
  {
    workflowId: {
      type: String,
      unique: true,
      default: () => randomUUID(),
    },

    partnerId: {
      type: String,
      required: true,
      index: true,
    },

    type: {
      type: String,
      required: true,
    },

    // Direct transaction reference for duplicate lookup
    transactionId: {
      type: String,
      default: null,
      index: true,
    },

    status: {
      type: String,
      enum: [
        "PENDING",
        "RUNNING",
        "WAITING_APPROVAL",
        "FAILED",
        "COMPLETED",
        "CANCELLED",
      ],
      default: "PENDING",
      index: true,
    },

    // ======================================
    // WORKFLOW EXECUTION LOCK
    // ======================================

    executionLock: {
      token: {
        type: String,
        default: null,
      },

      acquiredAt: {
        type: Date,
        default: null,
      },

      expiresAt: {
        type: Date,
        default: null,
      },
    },

    input: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },

    intent: {
      type: String,
      default: null,
    },

    // Workflow execution steps
    steps: {
      type: [workflowStepSchema],
      default: [],
    },

    // Current execution step
    currentStep: {
      type: Number,
      default: 0,
    },

    // Last successful checkpoint
    checkpoint: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // Workflow resume counter
    resumeCount: {
      type: Number,
      default: 0,
    },

    // ======================================
    // HUMAN-IN-THE-LOOP APPROVAL TRACKING
    // ======================================

    approval: {
      required: {
        type: Boolean,
        default: false,
      },

      status: {
        type: String,
        enum: [
          "NOT_REQUIRED",
          "PENDING",
          "APPROVED",
          "REJECTED",
        ],
        default: "NOT_REQUIRED",
      },

      approvedBy: {
        type: String,
        default: null,
      },

      approvedAt: {
        type: Date,
        default: null,
      },

      rejectedBy: {
        type: String,
        default: null,
      },

      rejectedAt: {
        type: Date,
        default: null,
      },

      rejectionReason: {
        type: String,
        default: null,
      },
    },

    // ======================================
    // WORKFLOW AUDIT HISTORY
    // ======================================

    auditLogs: {
      type: [workflowAuditSchema],
      default: [],
    },

    // Workflow error information
    error: {
      type: String,
      default: null,
    },

    startedAt: {
      type: Date,
      default: null,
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

// ==========================================
// DATABASE INDEXES
// ==========================================

workflowSchema.index({
  partnerId: 1,
  createdAt: -1,
});

workflowSchema.index({
  status: 1,
  updatedAt: 1,
});

workflowSchema.index({
  partnerId: 1,
  transactionId: 1,
  type: 1,
  status: 1,
});

workflowSchema.index({
  "auditLogs.timestamp": -1,
});

// ==========================================
// WORKFLOW MODEL
// ==========================================

const Workflow = mongoose.model("Workflow", workflowSchema);

module.exports = Workflow;