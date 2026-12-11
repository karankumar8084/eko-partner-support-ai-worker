const Workflow = require("../models/Workflow");
const Transaction = require("../models/Transaction");

const {
  startStep,
  completeStep,
  failWorkflow,
  requestApproval,
  updateWorkflowStatus,
  acquireWorkflowLock,
  renewWorkflowLock,
  releaseWorkflowLock,
} = require("./workflowManager");

// ==========================================
// LOCK CONFIGURATION
// ==========================================

const LOCK_DURATION_MS = 5 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 60 * 1000;

// ==========================================
// WORKFLOW EXECUTOR
// ==========================================

const executeWorkflow = async (workflowId, partnerId) => {
  let lockToken = null;
  let lockAcquired = false;
  let heartbeatTimer = null;
  let heartbeatPromise = null;
  let lockLost = false;

  try {
    let workflow = await Workflow.findOne({
      workflowId,
      partnerId,
    });

    if (!workflow) {
      throw new Error("Workflow not found.");
    }

    if (workflow.status !== "RUNNING") {
      throw new Error("Workflow is not running.");
    }

    if (workflow.type !== "REFUND_REQUEST") {
      throw new Error("Unsupported workflow type.");
    }

    // ==========================================
    // 1. ACQUIRE EXECUTION LOCK
    // ==========================================

    const lockResult = await acquireWorkflowLock(
      workflowId,
      partnerId,
      LOCK_DURATION_MS
    );

    workflow = lockResult.workflow;
    lockToken = lockResult.token;
    lockAcquired = true;

    // ==========================================
    // 2. START LOCK HEARTBEAT
    // ==========================================

    heartbeatTimer = setInterval(() => {
      if (heartbeatPromise || lockLost) {
        return;
      }

      heartbeatPromise = (async () => {
        try {
          await renewWorkflowLock(
            workflowId,
            partnerId,
            lockToken,
            LOCK_DURATION_MS
          );

          console.log(
            "Workflow lock renewed:",
            workflowId
          );

        } catch (heartbeatError) {
          lockLost = true;

          console.error(
            "Workflow heartbeat failed:",
            heartbeatError.message
          );

        } finally {
          heartbeatPromise = null;
        }
      })();

    }, HEARTBEAT_INTERVAL_MS);

    if (heartbeatTimer.unref) {
      heartbeatTimer.unref();
    }

    // ==========================================
    // 3. VALIDATE CHECKPOINT
    // ==========================================

    if (
      workflow.currentStep < 0 ||
      workflow.currentStep > workflow.steps.length
    ) {
      throw new Error("Invalid workflow checkpoint.");
    }

    // ==========================================
    // 4. EXECUTE REMAINING STEPS
    // ==========================================

    while (workflow.currentStep < workflow.steps.length) {

      if (lockLost) {
        throw new Error("Workflow execution lock lost.");
      }

      const stepIndex = workflow.currentStep;
      const step = workflow.steps[stepIndex];

      if (!step) {
        throw new Error("Workflow step not found.");
      }

      // SKIP COMPLETED STEPS

      if (step.status === "COMPLETED") {
        workflow.currentStep++;
        await workflow.save();
        continue;
      }

      if (!["PENDING", "FAILED"].includes(step.status)) {
        throw new Error(
          `Step cannot execute: ${step.name}, status: ${step.status}`
        );
      }

      // ==========================================
      // 5. HUMAN APPROVAL GATE
      // ==========================================

      if (step.name === "SIMULATE_REFUND") {

        if (
          workflow.approval.required &&
          workflow.approval.status !== "APPROVED"
        ) {
          workflow = await requestApproval(
            workflowId,
            partnerId,
            lockToken
          );

          return {
            success: true,
            status: workflow.status,
            message: "Waiting for admin approval.",
            workflow,
          };
        }
      }

      // ==========================================
      // 6. START STEP
      // ==========================================

      await startStep(
        workflowId,
        partnerId,
        stepIndex,
        lockToken
      );

      let output;

      // ==========================================
      // 7. VERIFY TRANSACTION
      // ==========================================

      if (step.name === "VERIFY_TRANSACTION") {

        const transaction = await Transaction.findOne({
          transactionId: workflow.input.transactionId,
          partnerId,
        }).lean();

        if (!transaction) {
          throw new Error(
            "Transaction verification failed."
          );
        }

        output = {
          transactionId: transaction.transactionId,
          amount: transaction.amount,
          status: transaction.status,
          verified: true,
        };
      }

      // ==========================================
      // 8. SIMULATE REFUND
      // ==========================================

      else if (step.name === "SIMULATE_REFUND") {

        if (
          workflow.approval.required &&
          workflow.approval.status !== "APPROVED"
        ) {
          throw new Error(
            "Admin approval is required."
          );
        }

        const transaction = await Transaction.findOne({
          transactionId: workflow.input.transactionId,
          partnerId,
        }).lean();

        if (!transaction) {
          throw new Error("Transaction not found.");
        }

        if (
          Number(transaction.amount) !==
          Number(workflow.input.amount)
        ) {
          throw new Error("Transaction amount mismatch.");
        }

        // Simulation only. No actual refund initiated.

        output = {
          transactionId: transaction.transactionId,
          amount: transaction.amount,
          simulationStatus: "SIMULATED",
          actualRefundInitiated: false,
          message:
            "Refund simulation completed successfully.",
        };

      } else {
        throw new Error(
          `Unsupported workflow step: ${step.name}`
        );
      }

      // ==========================================
      // 9. CHECK LOCK BEFORE COMPLETION
      // ==========================================

      if (lockLost) {
        throw new Error(
          "Workflow execution lock lost before step completion."
        );
      }

      // ==========================================
      // 10. COMPLETE STEP
      // ==========================================

      await completeStep(
        workflowId,
        partnerId,
        stepIndex,
        output,
        lockToken
      );

      // ==========================================
      // 11. RELOAD LATEST WORKFLOW
      // ==========================================

      workflow = await Workflow.findOne({
        workflowId,
        partnerId,
      });

      if (!workflow) {
        throw new Error(
          "Workflow not found after step completion."
        );
      }
    }

    // ==========================================
    // 12. FINAL LOCK CHECK
    // ==========================================

    if (lockLost) {
      throw new Error(
        "Workflow execution lock lost before completion."
      );
    }

    // ==========================================
    // 13. COMPLETE WORKFLOW
    // ==========================================

    workflow = await updateWorkflowStatus(
      workflowId,
      partnerId,
      "COMPLETED",
      lockToken
    );

    return {
      success: true,
      status: workflow.status,
      message: "Workflow completed successfully.",
      workflow,
    };

  } catch (error) {

    console.error(
      "Workflow Execution Error:",
      error.message
    );

    // MARK FAILED ONLY IF LOCK IS STILL OWNED

    if (lockAcquired && !lockLost) {
      try {
        await failWorkflow(
          workflowId,
          partnerId,
          error.message,
          lockToken
        );

      } catch (failureError) {
        console.error(
          "Workflow Failure Update Error:",
          failureError.message
        );
      }
    }

    return {
      success: false,
      status: lockAcquired ? "FAILED" : "NOT_EXECUTED",
      message: error.message,
    };

  } finally {

    // ==========================================
    // 14. STOP HEARTBEAT
    // ==========================================

    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
    }

    // WAIT FOR ANY ONGOING HEARTBEAT

    if (heartbeatPromise) {
      await heartbeatPromise;
    }

    // ==========================================
    // 15. RELEASE EXECUTION LOCK
    // ==========================================

    if (lockAcquired && lockToken) {
      try {
        await releaseWorkflowLock(
          workflowId,
          partnerId,
          lockToken
        );

        console.log(
          "Workflow lock released:",
          workflowId
        );

      } catch (releaseError) {
        console.error(
          "Workflow Lock Release Error:",
          releaseError.message
        );
      }
    }
  }
};

// ==========================================
// EXPORT
// ==========================================

module.exports = executeWorkflow;