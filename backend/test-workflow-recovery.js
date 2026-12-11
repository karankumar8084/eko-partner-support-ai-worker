require("dotenv").config();

const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const connectDB = require("./src/config/database");
const Workflow = require("./src/models/Workflow");

const {
  recoverStaleWorkflows,
} = require("./src/worker/workflowRecovery");

const {
  resumeWorkflow,
} = require("./src/worker/workflowManager");

// ==========================================
// CRASH RECOVERY + RESUME TEST
// ==========================================

const testCrashRecovery = async () => {
  let workflowId = null;
  let partnerId = "CRASH_RECOVERY_TEST";

  try {
    await connectDB();

    console.log("\n================================");
    console.log("WORKFLOW RECOVERY TEST STARTED");
    console.log("================================");

    // ======================================
    // 1. CREATE TEST WORKFLOW
    // ======================================

    console.log("\nCreating test workflow...");

    const workflow = await Workflow.create({
      partnerId,
      type: "REFUND_REQUEST",
      status: "RUNNING",

      input: {
        test: true,
        description: "Crash recovery test workflow",
      },

      currentStep: 0,

      checkpoint: {
        completedStep: -1,
        testCheckpoint: "PRESERVE_ME",
      },

      steps: [
        {
          stepId: randomUUID(),
          name: "VERIFY_TRANSACTION",
          status: "RUNNING",
          attempts: 1,
          startedAt: new Date(),
        },
        {
          stepId: randomUUID(),
          name: "SIMULATE_REFUND",
          status: "PENDING",
        },
      ],
    });

    workflowId = workflow.workflowId;

    console.log("Workflow ID:", workflowId);

    // ======================================
    // 2. SIMULATE SERVER INTERRUPTION
    // ======================================

    console.log("\nSimulating server interruption...");

    const oldDate = new Date(
      Date.now() - 10 * 60 * 1000
    );

    await Workflow.updateOne(
      {
        _id: workflow._id,
      },
      {
        $set: {
          updatedAt: oldDate,
        },
      },
      {
        timestamps: false,
      }
    );

    console.log("Old workflow timestamp assigned.");

    // ======================================
    // 3. RUN CRASH RECOVERY
    // ======================================

    console.log("\nRunning crash recovery...");

    const recoveredCount = await recoverStaleWorkflows();

    console.log("Recovered Count:", recoveredCount);

    // ======================================
    // 4. VERIFY CRASH RECOVERY
    // ======================================

    let recoveredWorkflow = await Workflow.findOne({
      workflowId,
      partnerId,
    });

    if (!recoveredWorkflow) {
      throw new Error("Recovered workflow not found.");
    }

    console.log("\n========== RECOVERY RESULT ==========");

    console.log(
      "Workflow Status:",
      recoveredWorkflow.status
    );

    console.log(
      "Step Status:",
      recoveredWorkflow.steps[0].status
    );

    console.log(
      "Checkpoint:",
      recoveredWorkflow.checkpoint
    );

    console.log(
      "Audit Events:",
      recoveredWorkflow.auditLogs.map(
        (log) => log.event
      )
    );

    const recoveryPassed =
      recoveredCount === 1 &&
      recoveredWorkflow.status === "FAILED" &&
      recoveredWorkflow.steps[0].status === "FAILED" &&
      recoveredWorkflow.checkpoint?.testCheckpoint ===
        "PRESERVE_ME" &&
      recoveredWorkflow.auditLogs.some(
        (log) => log.event === "WORKFLOW_FAILED"
      );

    if (!recoveryPassed) {
      throw new Error(
        "Crash recovery verification failed."
      );
    }

    console.log("\nCRASH RECOVERY TEST PASSED!");

    // ======================================
    // 5. MANUAL WORKFLOW RESUME
    // ======================================

    console.log("\n========== RESUME TEST ==========");

    const resumedWorkflow = await resumeWorkflow(
      workflowId,
      partnerId
    );

    console.log(
      "Workflow Status:",
      resumedWorkflow.status
    );

    console.log(
      "Resume Count:",
      resumedWorkflow.resumeCount
    );

    // ======================================
    // 6. VERIFY RESUME
    // ======================================

    recoveredWorkflow = await Workflow.findOne({
      workflowId,
      partnerId,
    });

    const resumePassed =
      recoveredWorkflow.status === "RUNNING" &&
      recoveredWorkflow.resumeCount === 1 &&
      recoveredWorkflow.auditLogs.some(
        (log) => log.event === "WORKFLOW_RESUMED"
      );

    if (!resumePassed) {
      throw new Error(
        "Workflow resume verification failed."
      );
    }

    console.log("\nWORKFLOW RESUME TEST PASSED!");

    // ======================================
    // 7. DUPLICATE RESUME PROTECTION
    // ======================================

    console.log("\n========== DUPLICATE RESUME TEST ==========");

    let duplicateResumeBlocked = false;

    try {
      await resumeWorkflow(
        workflowId,
        partnerId
      );
    } catch (error) {
      duplicateResumeBlocked = true;

      console.log(
        "Duplicate resume blocked:",
        error.message
      );
    }

    recoveredWorkflow = await Workflow.findOne({
      workflowId,
      partnerId,
    });

    const duplicateResumePassed =
      duplicateResumeBlocked &&
      recoveredWorkflow.status === "RUNNING" &&
      recoveredWorkflow.resumeCount === 1;

    if (!duplicateResumePassed) {
      throw new Error(
        "Duplicate resume protection test failed."
      );
    }

    console.log(
      "\nDUPLICATE RESUME TEST PASSED!"
    );

    // ======================================
    // 8. FINAL TEST SUMMARY
    // ======================================

    console.log("\n================================");
    console.log("ALL TESTS PASSED SUCCESSFULLY!");
    console.log("================================");

    console.log("1. Crash Recovery: PASSED");
    console.log("2. Checkpoint Preservation: PASSED");
    console.log("3. Manual Resume: PASSED");
    console.log("4. Duplicate Resume Protection: PASSED");

  } catch (error) {
    console.error("\nTEST FAILED:", error.message);

    process.exitCode = 1;

  } finally {
    // ======================================
    // CLEANUP TEST WORKFLOW
    // ======================================

    if (workflowId && mongoose.connection.readyState === 1) {
      await Workflow.deleteOne({
        workflowId,
        partnerId,
      });

      console.log("\nTest workflow cleaned up.");
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    console.log("Database connection closed.");
  }
};

// ==========================================
// RUN TEST
// ==========================================

testCrashRecovery();