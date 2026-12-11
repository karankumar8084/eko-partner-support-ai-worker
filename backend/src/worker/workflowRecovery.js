const Workflow = require("../models/Workflow");

const {
  resumeWorkflow,
} = require("./workflowManager");

const executeWorkflow = require("./workflowExecutor");

// ==========================================
// AUTOMATIC WORKFLOW RECOVERY
// ==========================================

const recoverStaleWorkflows = async (options = {}) => {
  const { autoResume = false } = options;

  try {
    const staleAfterMs = Number(
      process.env.WORKFLOW_STALE_AFTER_MS || 5 * 60 * 1000
    );

    if (
      !Number.isFinite(staleAfterMs) ||
      staleAfterMs <= 0
    ) {
      throw new Error("Invalid workflow stale timeout.");
    }

    const now = new Date();

    const cutoffTime = new Date(
      now.getTime() - staleAfterMs
    );

    // Find stale workflows without an active execution lock.

    const staleWorkflows = await Workflow.find({
      status: "RUNNING",
      updatedAt: { $lt: cutoffTime },

      $or: [
        { "executionLock.token": null },
        { "executionLock.token": { $exists: false } },
        { "executionLock.expiresAt": { $lte: now } },
        { "executionLock.expiresAt": null },
        { "executionLock.expiresAt": { $exists: false } },
      ],
    }).lean();

    let recoveredCount = 0;
    let resumedCount = 0;

    // ======================================
    // PROCESS STALE WORKFLOWS
    // ======================================

    for (const workflow of staleWorkflows) {
      try {
        const recoveryTime = new Date();

        const errorMessage =
          "Workflow interrupted due to server shutdown or unexpected failure.";

        const currentStep =
          workflow.steps[workflow.currentStep];

        const updateFields = {
          status: "FAILED",
          error: errorMessage,

          // Clear expired execution lock
          "executionLock.token": null,
          "executionLock.acquiredAt": null,
          "executionLock.expiresAt": null,
        };

        const auditLogs = [];

        // ==================================
        // MARK INTERRUPTED STEP AS FAILED
        // ==================================

        if (
          currentStep &&
          currentStep.status === "RUNNING"
        ) {
          updateFields[
            `steps.${workflow.currentStep}.status`
          ] = "FAILED";

          updateFields[
            `steps.${workflow.currentStep}.error`
          ] = errorMessage;

          updateFields[
            `steps.${workflow.currentStep}.completedAt`
          ] = recoveryTime;

          auditLogs.push({
            event: "STEP_FAILED",
            action:
              "Interrupted workflow step marked as failed",
            status: "FAILED",
            actor: "SYSTEM",
            details: {
              stepId: currentStep.stepId,
              stepName: currentStep.name,
            },
            error: errorMessage,
            timestamp: recoveryTime,
          });
        }

        // ==================================
        // WORKFLOW FAILURE AUDIT LOG
        // ==================================

        auditLogs.push({
          event: "WORKFLOW_FAILED",
          action:
            "Stale workflow recovered after interruption",
          status: "FAILED",
          actor: "SYSTEM",
          details: {
            workflowId: workflow.workflowId,
            currentStep: workflow.currentStep,
            checkpoint: workflow.checkpoint,
          },
          error: errorMessage,
          timestamp: recoveryTime,
        });

        // ==================================
        // ATOMIC RECOVERY UPDATE
        // ==================================

        const result = await Workflow.updateOne(
          {
            _id: workflow._id,
            status: "RUNNING",
            updatedAt: { $lt: cutoffTime },

            // Recheck lock before modifying workflow.
            $or: [
              { "executionLock.token": null },
              { "executionLock.token": { $exists: false } },
              {
                "executionLock.expiresAt": {
                  $lte: recoveryTime,
                },
              },
              { "executionLock.expiresAt": null },
              {
                "executionLock.expiresAt": {
                  $exists: false,
                },
              },
            ],
          },
          {
            $set: updateFields,

            $push: {
              auditLogs: {
                $each: auditLogs,
              },
            },
          }
        );

        if (result.modifiedCount === 0) {
          continue;
        }

        recoveredCount++;

        console.log(
          `Recovered workflow: ${workflow.workflowId}`
        );

        // ==================================
        // AUTOMATIC WORKFLOW RESUME
        // ==================================

        if (autoResume) {
          try {
            const resumedWorkflow = await resumeWorkflow(
              workflow.workflowId,
              workflow.partnerId
            );

            console.log(
              `Resuming workflow: ${workflow.workflowId}`
            );

            const execution = await executeWorkflow(
              workflow.workflowId,
              workflow.partnerId
            );

            if (execution.success) {
              resumedCount++;
            }

            console.log(
              "Workflow execution result:",
              {
                workflowId: workflow.workflowId,
                status: execution.status,
                success: execution.success,
                resumeCount: resumedWorkflow.resumeCount,
              }
            );

          } catch (resumeError) {
            console.error(
              `Workflow auto-resume failed: ${workflow.workflowId}`,
              resumeError.message
            );
          }
        }

      } catch (workflowError) {
        console.error(
          `Recovery failed for workflow ${workflow.workflowId}:`,
          workflowError.message
        );
      }
    }

    // ======================================
    // RECOVERY SUMMARY
    // ======================================

    const summary = {
      recoveredCount,
      resumedCount,
      autoResume,
    };

    console.log(
      "Workflow recovery completed:",
      summary
    );

    return recoveredCount;

  } catch (error) {
    console.error(
      "Workflow recovery error:",
      error.message
    );

    throw error;
  }
};

// ==========================================
// EXPORT
// ==========================================

module.exports = {
  recoverStaleWorkflows,
};