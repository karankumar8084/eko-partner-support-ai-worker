require("dotenv").config();

const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const connectDB = require("./src/config/database");

const Transaction = require("./src/models/Transaction");
const SupportTicket = require("./src/models/SupportTicket");
const Workflow = require("./src/models/Workflow");

const workflowTool = require("./src/tools/workflowTool");

const {
  approveWorkflow,
} = require("./src/worker/workflowManager");

const executeWorkflow = require("./src/worker/workflowExecutor");

// ==========================================
// WORKFLOW INTEGRATION TEST
// ==========================================

const runIntegrationTest = async () => {
  const partnerId = `INTEGRATION_TEST_${randomUUID()}`;

  const transactionId = `TXN_TEST_${randomUUID()}`;
  const ticketId = `TICKET_TEST_${randomUUID()}`;

  let workflowId = null;

  try {
    await connectDB();

    console.log("\n================================");
    console.log("WORKFLOW INTEGRATION TEST STARTED");
    console.log("================================");

    // ======================================
    // 1. CREATE SYNTHETIC TRANSACTION
    // ======================================

    console.log("\nTEST 1: Creating synthetic transaction");

    const transaction = await Transaction.create({
      transactionId,
      partnerId,
      serviceType: "UPI_PAYMENT",
      amount: 250,
      commission: 1.25,
      status: "SUCCESS",
      paymentMethod: "UPI",
      description: "Synthetic integration test transaction",
    });

    console.log("Transaction created:", transaction.transactionId);

    // ======================================
    // 2. CREATE SYNTHETIC SUPPORT TICKET
    // ======================================

    console.log("\nTEST 2: Creating refund support ticket");

    const ticket = await SupportTicket.create({
      ticketId,
      partnerId,
      transactionId,
      category: "REFUND_QUERY",
      description: "Synthetic refund integration test",
      status: "OPEN",
    });

    console.log("Ticket created:", ticket.ticketId);

    // ======================================
    // 3. CREATE REFUND WORKFLOW
    // ======================================

    console.log("\nTEST 3: Creating refund workflow");

    const creationResult = await workflowTool.execute({
      partnerId,
      transactionId,
      amount: 250,
      ticketId,
    });

    workflowId = creationResult.workflowId;

    console.log("Workflow ID:", workflowId);
    console.log("Workflow Status:", creationResult.status);

    if (
      !creationResult.success ||
      creationResult.status !== "WAITING_APPROVAL"
    ) {
      throw new Error(
        "Workflow did not enter WAITING_APPROVAL state."
      );
    }

    console.log("PASSED");

    // ======================================
    // 4. VERIFY TRANSACTION STEP
    // ======================================

    console.log("\nTEST 4: Verifying transaction step");

    let workflow = await Workflow.findOne({
      workflowId,
      partnerId,
    });

    const verificationPassed =
      workflow.status === "WAITING_APPROVAL" &&
      workflow.steps[0].status === "COMPLETED" &&
      workflow.steps[1].status === "PENDING" &&
      workflow.approval.status === "PENDING";

    if (!verificationPassed) {
      throw new Error(
        "Transaction verification or approval gate failed."
      );
    }

    console.log("Transaction verification: PASSED");
    console.log("Approval gate: PASSED");

    // ======================================
    // 5. ADMIN APPROVAL
    // ======================================

    console.log("\nTEST 5: Admin approval");

    const approvedWorkflow = await approveWorkflow(
      workflowId,
      partnerId,
      "INTEGRATION_TEST_ADMIN"
    );

    if (
      approvedWorkflow.status !== "RUNNING" ||
      approvedWorkflow.approval.status !== "APPROVED"
    ) {
      throw new Error("Admin approval failed.");
    }

    console.log("Admin approval: PASSED");

    // ======================================
    // 6. RESUME WORKFLOW EXECUTION
    // ======================================

    console.log("\nTEST 6: Executing approved workflow");

    const execution = await executeWorkflow(
      workflowId,
      partnerId
    );

    console.log("Execution Status:", execution.status);

    if (!execution.success || execution.status !== "COMPLETED") {
      throw new Error(
        `Workflow execution failed: ${execution.message}`
      );
    }

    console.log("Workflow execution: PASSED");

    // ======================================
    // 7. VERIFY FINAL WORKFLOW STATE
    // ======================================

    console.log("\nTEST 7: Verifying final workflow");

    workflow = await Workflow.findOne({
      workflowId,
      partnerId,
    });

    const allStepsCompleted = workflow.steps.every(
      (step) => step.status === "COMPLETED"
    );

    const finalStatePassed =
      workflow.status === "COMPLETED" &&
      workflow.approval.status === "APPROVED" &&
      allStepsCompleted &&
      workflow.steps.length === 2;

    if (!finalStatePassed) {
      throw new Error("Final workflow state verification failed.");
    }

    console.log("Workflow Status:", workflow.status);
    console.log("Step 1:", workflow.steps[0].status);
    console.log("Step 2:", workflow.steps[1].status);

    console.log("Final workflow state: PASSED");

    // ======================================
    // 8. VERIFY AUDIT HISTORY
    // ======================================

    console.log("\nTEST 8: Verifying audit history");

    const auditEvents = workflow.auditLogs.map(
      (log) => log.event
    );

    const requiredEvents = [
      "WORKFLOW_CREATED",
      "WORKFLOW_STARTED",
      "STEP_STARTED",
      "STEP_COMPLETED",
      "APPROVAL_REQUESTED",
      "APPROVAL_GRANTED",
      "WORKFLOW_COMPLETED",
    ];

    const missingEvents = requiredEvents.filter(
      (event) => !auditEvents.includes(event)
    );

    if (missingEvents.length > 0) {
      throw new Error(
        `Missing audit events: ${missingEvents.join(", ")}`
      );
    }

    console.log("Audit Events:", auditEvents);
    console.log("Audit history: PASSED");

    // ======================================
    // 9. VERIFY NO REAL REFUND INITIATED
    // ======================================

    console.log("\nTEST 9: Verifying simulation-only behavior");

    const simulationOutput = workflow.steps[1].output;

    const unchangedTransaction = await Transaction.findOne({
      transactionId,
      partnerId,
    }).lean();

    const simulationPassed =
      simulationOutput.simulationStatus === "SIMULATED" &&
      simulationOutput.actualRefundInitiated === false &&
      unchangedTransaction.status === "SUCCESS";

    if (!simulationPassed) {
      throw new Error(
        "Refund simulation safety verification failed."
      );
    }

    console.log("Simulation-only verification: PASSED");
    console.log("Actual refund initiated: NO");

    // ======================================
    // FINAL SUMMARY
    // ======================================

    console.log("\n================================");
    console.log("ALL INTEGRATION TESTS PASSED!");
    console.log("================================");

  } catch (error) {
    console.error("\nINTEGRATION TEST FAILED:", error.message);

    process.exitCode = 1;

  } finally {
    // ======================================
    // CLEANUP SYNTHETIC TEST DATA
    // ======================================

    if (mongoose.connection.readyState === 1) {
      if (workflowId) {
        await Workflow.deleteOne({
          workflowId,
          partnerId,
        });
      }

      await Transaction.deleteOne({
        transactionId,
        partnerId,
      });

      await SupportTicket.deleteOne({
        ticketId,
        partnerId,
      });

      console.log("\nSynthetic test data cleaned up.");

      await mongoose.disconnect();
    }

    console.log("Database connection closed.");
  }
};

// ==========================================
// RUN TEST
// ==========================================

runIntegrationTest();