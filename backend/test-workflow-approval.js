require("dotenv").config();

const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const connectDB = require("./src/config/database");
const Workflow = require("./src/models/Workflow");

const {
  approveWorkflow,
  rejectWorkflow,
} = require("./src/worker/workflowManager");

// ==========================================
// WORKFLOW APPROVAL AND REJECTION TESTS
// ==========================================

const createdWorkflowIds = [];

const createTestWorkflow = async (partnerId) => {
  const workflow = await Workflow.create({
    partnerId,
    type: "REFUND_REQUEST",

    status: "WAITING_APPROVAL",

    input: {
      test: true,
      description: "Approval and rejection test",
    },

    approval: {
      required: true,
      status: "PENDING",
    },

    steps: [
      {
        stepId: randomUUID(),
        name: "VERIFY_TRANSACTION",
        status: "COMPLETED",
      },
      {
        stepId: randomUUID(),
        name: "SIMULATE_REFUND",
        status: "PENDING",
      },
    ],

    currentStep: 1,
  });

  createdWorkflowIds.push(workflow.workflowId);

  return workflow;
};

const runTests = async () => {
  const partnerId = `APPROVAL_TEST_${randomUUID()}`;

  try {
    await connectDB();

    console.log("\n================================");
    console.log("WORKFLOW APPROVAL TEST STARTED");
    console.log("================================");

    // ======================================
    // TEST 1: SUCCESSFUL APPROVAL
    // ======================================

    console.log("\nTEST 1: Successful Approval");

    const approvalWorkflow =
      await createTestWorkflow(partnerId);

    const approvedWorkflow = await approveWorkflow(
      approvalWorkflow.workflowId,
      partnerId,
      "TEST_ADMIN"
    );

    const approvalPassed =
      approvedWorkflow.status === "RUNNING" &&
      approvedWorkflow.approval.status === "APPROVED" &&
      approvedWorkflow.approval.approvedBy === "TEST_ADMIN" &&
      approvedWorkflow.approval.approvedAt !== null &&
      approvedWorkflow.auditLogs.some(
        (log) => log.event === "APPROVAL_GRANTED"
      );

    if (!approvalPassed) {
      throw new Error("Successful approval test failed.");
    }

    console.log("PASSED");

    // ======================================
    // TEST 2: DUPLICATE APPROVAL BLOCKED
    // ======================================

    console.log("\nTEST 2: Duplicate Approval Protection");

    let duplicateApprovalBlocked = false;

    try {
      await approveWorkflow(
        approvalWorkflow.workflowId,
        partnerId,
        "TEST_ADMIN_2"
      );
    } catch (error) {
      duplicateApprovalBlocked = true;
      console.log("Duplicate approval blocked:", error.message);
    }

    const afterDuplicateApproval = await Workflow.findOne({
      workflowId: approvalWorkflow.workflowId,
      partnerId,
    });

    const duplicateApprovalPassed =
      duplicateApprovalBlocked &&
      afterDuplicateApproval.status === "RUNNING" &&
      afterDuplicateApproval.approval.status === "APPROVED" &&
      afterDuplicateApproval.approval.approvedBy === "TEST_ADMIN";

    if (!duplicateApprovalPassed) {
      throw new Error("Duplicate approval protection failed.");
    }

    console.log("PASSED");

    // ======================================
    // TEST 3: SUCCESSFUL REJECTION
    // ======================================

    console.log("\nTEST 3: Successful Rejection");

    const rejectionWorkflow =
      await createTestWorkflow(partnerId);

    const rejectedWorkflow = await rejectWorkflow(
      rejectionWorkflow.workflowId,
      partnerId,
      "TEST_ADMIN",
      "Synthetic rejection test"
    );

    const rejectionPassed =
      rejectedWorkflow.status === "CANCELLED" &&
      rejectedWorkflow.approval.status === "REJECTED" &&
      rejectedWorkflow.approval.rejectedBy === "TEST_ADMIN" &&
      rejectedWorkflow.approval.rejectionReason ===
        "Synthetic rejection test" &&
      rejectedWorkflow.auditLogs.some(
        (log) => log.event === "APPROVAL_REJECTED"
      ) &&
      rejectedWorkflow.auditLogs.some(
        (log) => log.event === "WORKFLOW_CANCELLED"
      );

    if (!rejectionPassed) {
      throw new Error("Successful rejection test failed.");
    }

    console.log("PASSED");

    // ======================================
    // TEST 4: DUPLICATE REJECTION BLOCKED
    // ======================================

    console.log("\nTEST 4: Duplicate Rejection Protection");

    let duplicateRejectionBlocked = false;

    try {
      await rejectWorkflow(
        rejectionWorkflow.workflowId,
        partnerId,
        "TEST_ADMIN_2",
        "Second rejection attempt"
      );
    } catch (error) {
      duplicateRejectionBlocked = true;
      console.log("Duplicate rejection blocked:", error.message);
    }

    const afterDuplicateRejection = await Workflow.findOne({
      workflowId: rejectionWorkflow.workflowId,
      partnerId,
    });

    const duplicateRejectionPassed =
      duplicateRejectionBlocked &&
      afterDuplicateRejection.status === "CANCELLED" &&
      afterDuplicateRejection.approval.status === "REJECTED" &&
      afterDuplicateRejection.approval.rejectedBy === "TEST_ADMIN" &&
      afterDuplicateRejection.approval.rejectionReason ===
        "Synthetic rejection test";

    if (!duplicateRejectionPassed) {
      throw new Error("Duplicate rejection protection failed.");
    }

    console.log("PASSED");

    // ======================================
    // TEST 5: SIMULTANEOUS APPROVAL/REJECTION
    // ======================================

    console.log("\nTEST 5: Concurrent Approval/Rejection");

    const concurrentWorkflow =
      await createTestWorkflow(partnerId);

    const results = await Promise.allSettled([
      approveWorkflow(
        concurrentWorkflow.workflowId,
        partnerId,
        "APPROVAL_ADMIN"
      ),

      rejectWorkflow(
        concurrentWorkflow.workflowId,
        partnerId,
        "REJECTION_ADMIN",
        "Concurrent rejection test"
      ),
    ]);

    const successfulOperations = results.filter(
      (result) => result.status === "fulfilled"
    );

    const failedOperations = results.filter(
      (result) => result.status === "rejected"
    );

    const finalWorkflow = await Workflow.findOne({
      workflowId: concurrentWorkflow.workflowId,
      partnerId,
    });

    const concurrentPassed =
      successfulOperations.length === 1 &&
      failedOperations.length === 1 &&
      (
        (
          finalWorkflow.status === "RUNNING" &&
          finalWorkflow.approval.status === "APPROVED"
        ) ||
        (
          finalWorkflow.status === "CANCELLED" &&
          finalWorkflow.approval.status === "REJECTED"
        )
      );

    if (!concurrentPassed) {
      throw new Error(
        "Concurrent approval/rejection test failed."
      );
    }

    console.log("Successful operations:", successfulOperations.length);
    console.log("Rejected operations:", failedOperations.length);
    console.log("Final workflow status:", finalWorkflow.status);
    console.log("PASSED");

    // ======================================
    // FINAL SUMMARY
    // ======================================

    console.log("\n================================");
    console.log("ALL APPROVAL TESTS PASSED!");
    console.log("================================");

    console.log("1. Successful Approval: PASSED");
    console.log("2. Duplicate Approval: PASSED");
    console.log("3. Successful Rejection: PASSED");
    console.log("4. Duplicate Rejection: PASSED");
    console.log("5. Concurrent Approval/Rejection: PASSED");

  } catch (error) {
    console.error("\nTEST FAILED:", error.message);
    process.exitCode = 1;

  } finally {
    // ======================================
    // CLEANUP SYNTHETIC TEST WORKFLOWS
    // ======================================

    if (mongoose.connection.readyState === 1) {
      if (createdWorkflowIds.length > 0) {
        await Workflow.deleteMany({
          workflowId: {
            $in: createdWorkflowIds,
          },
          partnerId,
        });

        console.log("\nSynthetic test workflows cleaned up.");
      }

      await mongoose.disconnect();
    }

    console.log("Database connection closed.");
  }
};

// ==========================================
// RUN TESTS
// ==========================================

runTests();