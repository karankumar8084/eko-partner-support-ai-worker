const Workflow = require("../models/Workflow");
const { randomUUID } = require("crypto");
// ==========================================
// AUDIT LOG HELPER
// ==========================================

const addAuditLog = (
  workflow,
  event,
  action,
  status = "INFO",
  actor = "SYSTEM",
  details = null,
  error = null
) => {
  workflow.auditLogs.push({
    event,
    action,
    status,
    actor,
    details,
    error,
    timestamp: new Date(),
  });
};

// ==========================================
// 1. CREATE NEW WORKFLOW
// ==========================================

const createWorkflow = async ({
  partnerId,
  type,
  input,
  intent = null,
  steps = [],
}) => {
  if (!partnerId || !type || input === undefined) {
    throw new Error(
      "Partner ID, workflow type and input are required."
    );
  }

  const workflow = await Workflow.create({
    partnerId,
    type,
    input,
    intent,
    status: "PENDING",

    steps: steps.map((step, index) => ({
      stepId: `STEP-${index + 1}`,
      name: step,
      status: "PENDING",
    })),

    auditLogs: [
      {
        event: "WORKFLOW_CREATED",
        action: "Workflow created",
        status: "SUCCESS",
        actor: partnerId,
        details: {
          type,
          intent,
          totalSteps: steps.length,
        },
      },
    ],
  });

  return workflow;
};

// ==========================================
// 2. START WORKFLOW
// ==========================================

const startWorkflow = async (workflowId, partnerId) => {
  const workflow = await Workflow.findOne({
    workflowId,
    partnerId,
    status: "PENDING",
  });

  if (!workflow) {
    throw new Error(
      "Workflow not found or cannot be started."
    );
  }

  workflow.status = "RUNNING";
  workflow.startedAt = new Date();

  addAuditLog(
    workflow,
    "WORKFLOW_STARTED",
    "Workflow execution started",
    "SUCCESS",
    partnerId
  );

  await workflow.save();

  return workflow;
};

// ==========================================
// 3. START WORKFLOW STEP
// ==========================================

// ==========================================
// START WORKFLOW STEP (ATOMIC + LOCK VALIDATION)
// ==========================================

const startStep = async (
  workflowId,
  partnerId,
  stepIndex,
  lockToken
) => {
  if (!lockToken) {
    throw new Error("Workflow lock token is required.");
  }

  const now = new Date();

  const workflow = await Workflow.findOne({
    workflowId,
    partnerId,
    status: "RUNNING",
    "executionLock.token": lockToken,
    "executionLock.expiresAt": { $gt: now },
  }).lean();

  if (!workflow) {
    throw new Error(
      "Workflow lock is invalid, expired, or workflow is not running."
    );
  }

  if (stepIndex !== workflow.currentStep) {
    throw new Error("Invalid step sequence.");
  }

  const step = workflow.steps[stepIndex];

  if (!step) {
    throw new Error("Invalid workflow step.");
  }

  if (!["PENDING", "FAILED"].includes(step.status)) {
    throw new Error("This step cannot be started.");
  }

  const nextAttempt = Number(step.attempts || 0) + 1;

  const updatedWorkflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "RUNNING",
      currentStep: stepIndex,
      "executionLock.token": lockToken,
      "executionLock.expiresAt": { $gt: now },
      steps: {
        $elemMatch: {
          stepId: step.stepId,
          status: { $in: ["PENDING", "FAILED"] },
        },
      },
    },
    {
      $set: {
        "steps.$[step].status": "RUNNING",
        "steps.$[step].startedAt": now,
        "steps.$[step].error": null,
      },
      $inc: {
        "steps.$[step].attempts": 1,
      },
      $push: {
        auditLogs: {
          event: "STEP_STARTED",
          action: `Step started: ${step.name}`,
          status: "INFO",
          actor: "SYSTEM",
          details: {
            stepId: step.stepId,
            stepIndex,
            attempt: nextAttempt,
          },
          error: null,
          timestamp: now,
        },
      },
    },
    {
      new: true,
      runValidators: true,
      arrayFilters: [
        {
          "step.stepId": step.stepId,
          "step.status": { $in: ["PENDING", "FAILED"] },
        },
      ],
    }
  );

  if (!updatedWorkflow) {
    throw new Error(
      "Step could not be started. Lock may have expired or step may already be running."
    );
  }

  return updatedWorkflow;
};
// ==========================================
// 4. COMPLETE WORKFLOW STEP
// ==========================================

// ==========================================
// 4. COMPLETE WORKFLOW STEP (ATOMIC)
// ==========================================

// ==========================================
// COMPLETE WORKFLOW STEP (ATOMIC + LOCK VALIDATION)
// ==========================================

const completeStep = async (
  workflowId,
  partnerId,
  stepIndex,
  output,
  lockToken
) => {
  if (!lockToken) {
    throw new Error("Workflow lock token is required.");
  }

  const now = new Date();

  const workflow = await Workflow.findOne({
    workflowId,
    partnerId,
    status: "RUNNING",
    "executionLock.token": lockToken,
    "executionLock.expiresAt": { $gt: now },
  }).lean();

  if (!workflow) {
    throw new Error(
      "Workflow lock is invalid, expired, or workflow is not running."
    );
  }

  if (stepIndex !== workflow.currentStep) {
    throw new Error("Invalid step sequence.");
  }

  const step = workflow.steps[stepIndex];

  if (!step || step.status !== "RUNNING") {
    throw new Error("Step is not running.");
  }

  const updatedWorkflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "RUNNING",
      currentStep: stepIndex,
      "executionLock.token": lockToken,
      "executionLock.expiresAt": { $gt: now },
      steps: {
        $elemMatch: {
          stepId: step.stepId,
          status: "RUNNING",
        },
      },
    },
    {
      $set: {
        "steps.$[step].status": "COMPLETED",
        "steps.$[step].output": output,
        "steps.$[step].completedAt": now,
        "steps.$[step].error": null,
        checkpoint: {
          completedStep: stepIndex,
          output,
          savedAt: now,
        },
      },

      $inc: {
        currentStep: 1,
      },

      $push: {
        auditLogs: {
          event: "STEP_COMPLETED",
          action: `Step completed: ${step.name}`,
          status: "SUCCESS",
          actor: "SYSTEM",
          details: {
            stepId: step.stepId,
            stepIndex,
            attempts: step.attempts,
          },
          error: null,
          timestamp: now,
        },
      },
    },
    {
      new: true,
      runValidators: true,
      arrayFilters: [
        {
          "step.stepId": step.stepId,
          "step.status": "RUNNING",
        },
      ],
    }
  );

  if (!updatedWorkflow) {
    throw new Error(
      "Step could not be completed. Lock may have expired or its state may have changed."
    );
  }

  return updatedWorkflow;
};


// ==========================================
// 5. FAIL WORKFLOW (ATOMIC + LOCK VALIDATION)
// ==========================================

const failWorkflow = async (
  workflowId,
  partnerId,
  errorMessage,
  lockToken
) => {
  if (!lockToken) {
    throw new Error("Workflow lock token is required.");
  }

  const now = new Date();

  const workflow = await Workflow.findOne({
    workflowId,
    partnerId,
    status: "RUNNING",
    "executionLock.token": lockToken,
    "executionLock.expiresAt": { $gt: now },
  }).lean();

  if (!workflow) {
    throw new Error(
      "Workflow lock is invalid, expired, or workflow not found."
    );
  }

  const currentStep = workflow.steps[workflow.currentStep];
  const auditEntries = [];

  if (currentStep && currentStep.status === "RUNNING") {
    auditEntries.push({
      event: "STEP_FAILED",
      action: `Step failed: ${currentStep.name}`,
      status: "FAILED",
      actor: "SYSTEM",
      details: {
        stepId: currentStep.stepId,
        stepIndex: workflow.currentStep,
        attempts: currentStep.attempts,
      },
      error: errorMessage,
      timestamp: now,
    });
  }

  auditEntries.push({
    event: "WORKFLOW_FAILED",
    action: "Workflow execution failed",
    status: "FAILED",
    actor: "SYSTEM",
    details: {
      workflowId,
      currentStep: workflow.currentStep,
    },
    error: errorMessage,
    timestamp: now,
  });

  const filter = {
    workflowId,
    partnerId,
    status: "RUNNING",
    currentStep: workflow.currentStep,
    "executionLock.token": lockToken,
    "executionLock.expiresAt": { $gt: now },
  };

  const update = {
    $set: {
      status: "FAILED",
      error: errorMessage,
    },
    $push: {
      auditLogs: {
        $each: auditEntries,
      },
    },
  };

  const options = {
    new: true,
    runValidators: true,
  };

  if (currentStep && currentStep.status === "RUNNING") {
    filter.steps = {
      $elemMatch: {
        stepId: currentStep.stepId,
        status: "RUNNING",
      },
    };

    update.$set["steps.$[step].status"] = "FAILED";
    update.$set["steps.$[step].error"] = errorMessage;

    options.arrayFilters = [
      {
        "step.stepId": currentStep.stepId,
        "step.status": "RUNNING",
      },
    ];
  }

  const updatedWorkflow = await Workflow.findOneAndUpdate(
    filter,
    update,
    options
  );

  if (!updatedWorkflow) {
    throw new Error(
      "Workflow failure update was skipped because its state changed or lock expired."
    );
  }

  return updatedWorkflow;
};


// ==========================================
// 6. RESUME FAILED WORKFLOW (ATOMIC)
// ==========================================

const resumeWorkflow = async (workflowId, partnerId) => {
  const now = new Date();

  const workflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "FAILED",
    },
    {
      $set: {
        status: "RUNNING",
        error: null,
        "executionLock.token": null,
        "executionLock.acquiredAt": null,
        "executionLock.expiresAt": null,
      },

      $inc: {
        resumeCount: 1,
      },

      $push: {
        auditLogs: {
          event: "WORKFLOW_RESUMED",
          action: "Workflow resumed after failure",
          status: "SUCCESS",
          actor: partnerId,
          details: null,
          error: null,
          timestamp: now,
        },
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!workflow) {
    throw new Error(
      "Failed workflow not found or already resumed."
    );
  }

  return workflow;
};


// ==========================================
// 7. GET WORKFLOW
// ==========================================

const getWorkflow = async (workflowId, partnerId) => {
  return Workflow.findOne({
    workflowId,
    partnerId,
  });
};


// ==========================================
// 8. REQUEST HUMAN APPROVAL (ATOMIC)
// ==========================================

const requestApproval = async (
  workflowId,
  partnerId,
  lockToken
) => {
  if (!lockToken) {
    throw new Error("Workflow lock token is required.");
  }

  const now = new Date();

  const workflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "RUNNING",
      "executionLock.token": lockToken,
      "executionLock.expiresAt": { $gt: now },
    },
    {
      $set: {
        status: "WAITING_APPROVAL",
        "approval.required": true,
        "approval.status": "PENDING",
        "approval.approvedBy": null,
        "approval.approvedAt": null,
        "approval.rejectedBy": null,
        "approval.rejectedAt": null,
        "approval.rejectionReason": null,
      },

      $push: {
        auditLogs: {
          event: "APPROVAL_REQUESTED",
          action: "Human approval requested",
          status: "PENDING",
          actor: "SYSTEM",
          details: null,
          error: null,
          timestamp: now,
        },
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!workflow) {
    throw new Error(
      "Workflow lock is invalid or workflow is not running."
    );
  }

  return workflow;
};


// ==========================================
// 9. APPROVE WORKFLOW (ATOMIC)
// ==========================================

const approveWorkflow = async (
  workflowId,
  partnerId,
  approvedBy
) => {
  if (!approvedBy) {
    throw new Error("Approver ID is required.");
  }

  const now = new Date();

  const workflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "WAITING_APPROVAL",
      "approval.status": "PENDING",
    },
    {
      $set: {
        status: "RUNNING",
        "approval.status": "APPROVED",
        "approval.approvedBy": approvedBy,
        "approval.approvedAt": now,
        "approval.rejectedBy": null,
        "approval.rejectedAt": null,
        "approval.rejectionReason": null,
      },

      $push: {
        auditLogs: {
          event: "APPROVAL_GRANTED",
          action: "Workflow approved by admin",
          status: "SUCCESS",
          actor: approvedBy,
          details: null,
          error: null,
          timestamp: now,
        },
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!workflow) {
    throw new Error(
      "Workflow is not waiting for approval."
    );
  }

  return workflow;
};


// ==========================================
// 10. REJECT WORKFLOW (ATOMIC)
// ==========================================

const rejectWorkflow = async (
  workflowId,
  partnerId,
  rejectedBy,
  reason
) => {
  if (!rejectedBy) {
    throw new Error("Rejecting admin ID is required.");
  }

  if (!reason || !reason.trim()) {
    throw new Error("Rejection reason is required.");
  }

  const rejectionReason = reason.trim();
  const now = new Date();

  const workflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "WAITING_APPROVAL",
      "approval.status": "PENDING",
    },
    {
      $set: {
        status: "CANCELLED",
        error: `Approval rejected: ${rejectionReason}`,

        "approval.status": "REJECTED",
        "approval.rejectedBy": rejectedBy,
        "approval.rejectedAt": now,
        "approval.rejectionReason": rejectionReason,

        "approval.approvedBy": null,
        "approval.approvedAt": null,

        "executionLock.token": null,
        "executionLock.acquiredAt": null,
        "executionLock.expiresAt": null,
      },

      $push: {
        auditLogs: {
          $each: [
            {
              event: "APPROVAL_REJECTED",
              action: "Workflow rejected by admin",
              status: "FAILED",
              actor: rejectedBy,
              details: null,
              error: rejectionReason,
              timestamp: now,
            },
            {
              event: "WORKFLOW_CANCELLED",
              action: "Workflow cancelled after approval rejection",
              status: "INFO",
              actor: rejectedBy,
              details: null,
              error: null,
              timestamp: now,
            },
          ],
        },
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!workflow) {
    throw new Error(
      "Workflow is not waiting for approval."
    );
  }

  return workflow;
};


// ==========================================
// 11. UPDATE WORKFLOW STATUS (ATOMIC)
// ==========================================

const updateWorkflowStatus = async (
  workflowId,
  partnerId,
  status,
  lockToken
) => {
  const allowedStatuses = [
    "WAITING_APPROVAL",
    "COMPLETED",
    "CANCELLED",
  ];

  if (!allowedStatuses.includes(status)) {
    throw new Error("Invalid workflow status.");
  }

  if (!lockToken) {
    throw new Error("Workflow lock token is required.");
  }

  const now = new Date();

  const filter = {
    workflowId,
    partnerId,
    status: "RUNNING",
    "executionLock.token": lockToken,
    "executionLock.expiresAt": { $gt: now },
  };

  const update = {
    $set: {
      status,
    },
  };

  let auditLog;

  if (status === "COMPLETED") {
    filter["steps.0"] = { $exists: true };

    filter.steps = {
      $not: {
        $elemMatch: {
          status: { $ne: "COMPLETED" },
        },
      },
    };

    update.$set.completedAt = now;

    auditLog = {
      event: "WORKFLOW_COMPLETED",
      action: "Workflow completed successfully",
      status: "SUCCESS",
      actor: "SYSTEM",
      details: null,
      error: null,
      timestamp: now,
    };
  }

  if (status === "WAITING_APPROVAL") {
    update.$set["approval.required"] = true;
    update.$set["approval.status"] = "PENDING";

    auditLog = {
      event: "APPROVAL_REQUESTED",
      action: "Human approval requested",
      status: "PENDING",
      actor: "SYSTEM",
      details: null,
      error: null,
      timestamp: now,
    };
  }

  if (status === "CANCELLED") {
    update.$set["approval.status"] = "REJECTED";

    auditLog = {
      event: "WORKFLOW_CANCELLED",
      action: "Workflow cancelled",
      status: "INFO",
      actor: partnerId,
      details: null,
      error: null,
      timestamp: now,
    };
  }

  update.$push = {
    auditLogs: auditLog,
  };

  const workflow = await Workflow.findOneAndUpdate(
    filter,
    update,
    {
      new: true,
      runValidators: true,
    }
  );

  if (!workflow) {
    throw new Error(
      "Workflow status update failed. Lock may have expired or workflow state may have changed."
    );
  }

  return workflow;
};


// ==========================================
// 12. ACQUIRE WORKFLOW EXECUTION LOCK
// ==========================================

const acquireWorkflowLock = async (
  workflowId,
  partnerId,
  lockDurationMs = 5 * 60 * 1000
) => {
  if (
    !Number.isFinite(lockDurationMs) ||
    lockDurationMs <= 0
  ) {
    throw new Error(
      "A valid workflow lock duration is required."
    );
  }

  const now = new Date();
  const token = randomUUID();

  const expiresAt = new Date(
    now.getTime() + lockDurationMs
  );

  const workflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "RUNNING",

      $or: [
        { "executionLock.token": null },
        { "executionLock.token": { $exists: false } },
        { "executionLock.expiresAt": { $lte: now } },
      ],
    },
    {
      $set: {
        "executionLock.token": token,
        "executionLock.acquiredAt": now,
        "executionLock.expiresAt": expiresAt,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!workflow) {
    throw new Error(
      "Workflow is already being executed or is not available."
    );
  }

  return {
    workflow,
    token,
  };
};


// ==========================================
// 13. RELEASE WORKFLOW EXECUTION LOCK
// ==========================================
const renewWorkflowLock = async (
  workflowId,
  partnerId,
  token,
  lockDurationMs = 5 * 60 * 1000
) => {
  if (!token) {
    throw new Error("Workflow lock token is required.");
  }

  if (
    !Number.isFinite(lockDurationMs) ||
    lockDurationMs <= 0
  ) {
    throw new Error("A valid workflow lock duration is required.");
  }

  const now = new Date();

  const newExpiresAt = new Date(
    now.getTime() + lockDurationMs
  );

  const workflow = await Workflow.findOneAndUpdate(
    {
      workflowId,
      partnerId,
      status: "RUNNING",
      "executionLock.token": token,
      "executionLock.expiresAt": { $gt: now },
    },
    {
      $set: {
        "executionLock.expiresAt": newExpiresAt,
      },
    },
    { new: true }
  );

  if (!workflow) {
    throw new Error(
      "Workflow lock is invalid or expired. Renewal failed."
    );
  }

  return workflow;
};
const releaseWorkflowLock = async (
  workflowId,
  partnerId,
  token
) => {
  if (!token) {
    throw new Error("Workflow lock token is required.");
  }

  const result = await Workflow.updateOne(
    {
      workflowId,
      partnerId,
      "executionLock.token": token,
    },
    {
      $set: {
        "executionLock.token": null,
        "executionLock.acquiredAt": null,
        "executionLock.expiresAt": null,
      },
    }
  );

  return result.modifiedCount === 1;
};


// ==========================================
// EXPORT FUNCTIONS
// ==========================================

module.exports = {
  createWorkflow,
  startWorkflow,
  startStep,
  completeStep,
  failWorkflow,
  resumeWorkflow,
  getWorkflow,
  requestApproval,
  approveWorkflow,
  rejectWorkflow,
  updateWorkflowStatus,
  acquireWorkflowLock,
  renewWorkflowLock,
  releaseWorkflowLock,
};
