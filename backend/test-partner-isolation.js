require("dotenv").config();

const mongoose = require("mongoose");
const { randomBytes, randomUUID } = require("crypto");

const connectDB = require("./src/config/database");

const Transaction = require("./src/models/Transaction");
const SupportTicket = require("./src/models/SupportTicket");
const Workflow = require("./src/models/Workflow");

const transactionTool = require("./src/tools/transactionTool");
const ticketTool = require("./src/tools/ticketTool");
const workflowTool = require("./src/tools/workflowTool");

const runTests = async () => {
  const uniqueId = randomUUID();

  const partnerA = `ISOLATION_A_${uniqueId}`;
  const partnerB = `ISOLATION_B_${uniqueId}`;

  const transactionA = `TXN${randomBytes(8).toString("hex")}`;
  const transactionB = `TXN${randomBytes(8).toString("hex")}`;

  const ticketIds = [];
  const workflowIds = [];

  let connected = false;

  try {
    await connectDB();
    connected = true;

    console.log("\n================================");
    console.log("PARTNER ISOLATION TEST STARTED");
    console.log("================================");

    // 1. Create synthetic transactions

    await Transaction.create([
      {
        transactionId: transactionA,
        partnerId: partnerA,
        serviceType: "UPI_PAYMENT",
        amount: 250,
        status: "SUCCESS",
        paymentMethod: "UPI",
      },
      {
        transactionId: transactionB,
        partnerId: partnerB,
        serviceType: "UPI_PAYMENT",
        amount: 500,
        status: "SUCCESS",
        paymentMethod: "UPI",
      },
    ]);

    console.log("Synthetic transactions created.");

    // 2. Partner A accesses own transaction

    const ownA = await transactionTool.execute({
      transactionId: transactionA,
      partnerId: partnerA,
    });

    if (!ownA.verified) {
      throw new Error("Partner A own transaction test failed.");
    }

    console.log("TEST 1: Partner A own transaction PASSED");

    // 3. Partner B accesses own transaction

    const ownB = await transactionTool.execute({
      transactionId: transactionB,
      partnerId: partnerB,
    });

    if (!ownB.verified) {
      throw new Error("Partner B own transaction test failed.");
    }

    console.log("TEST 2: Partner B own transaction PASSED");

    // 4. Partner A tries Partner B transaction

    let crossTransactionBlocked = false;

    try {
      await transactionTool.execute({
        transactionId: transactionB,
        partnerId: partnerA,
      });
    } catch (error) {
      crossTransactionBlocked = true;
      console.log("Expected rejection:", error.message);
    }

    if (!crossTransactionBlocked) {
      throw new Error("Cross-partner transaction access was allowed.");
    }

    console.log("TEST 3: Cross-partner transaction blocked PASSED");

    // 5. Create Partner B refund ticket

    const ticketB = await ticketTool.execute({
      partnerId: partnerB,
      transactionId: transactionB,
      category: "REFUND_QUERY",
      description: "Synthetic isolation test ticket",
    });

    ticketIds.push(ticketB.ticketId);

    // 6. Partner A tries creating ticket against Partner B transaction

    let crossTicketBlocked = false;

    try {
      await ticketTool.execute({
        partnerId: partnerA,
        transactionId: transactionB,
        category: "REFUND_QUERY",
        description: "Unauthorized synthetic ticket test",
      });
    } catch (error) {
      crossTicketBlocked = true;
      console.log("Expected rejection:", error.message);
    }

    if (!crossTicketBlocked) {
      throw new Error("Cross-partner ticket creation was allowed.");
    }

    console.log("TEST 4: Cross-partner ticket creation blocked PASSED");

    // 7. Partner A tries creating workflow using Partner B data

    let crossWorkflowBlocked = false;

    try {
      await workflowTool.execute({
        partnerId: partnerA,
        transactionId: transactionB,
        amount: 500,
        ticketId: ticketB.ticketId,
      });
    } catch (error) {
      crossWorkflowBlocked = true;
      console.log("Expected rejection:", error.message);
    }

    if (!crossWorkflowBlocked) {
      throw new Error("Cross-partner workflow creation was allowed.");
    }

    console.log("TEST 5: Cross-partner workflow blocked PASSED");

    // 8. Verify legitimate Partner A refund workflow

    const ticketA = await ticketTool.execute({
      partnerId: partnerA,
      transactionId: transactionA,
      category: "REFUND_QUERY",
      description: "Legitimate synthetic refund test",
    });

    ticketIds.push(ticketA.ticketId);

    const workflowResult = await workflowTool.execute({
      partnerId: partnerA,
      transactionId: transactionA,
      amount: 250,
      ticketId: ticketA.ticketId,
    });

    if (
      !workflowResult.success ||
      workflowResult.status !== "WAITING_APPROVAL"
    ) {
      throw new Error("Partner A legitimate workflow test failed.");
    }

    workflowIds.push(workflowResult.workflowId);

    console.log("TEST 6: Partner A legitimate workflow PASSED");

    console.log("\n================================");
    console.log("ALL PARTNER ISOLATION TESTS PASSED!");
    console.log("================================");

  } catch (error) {
    console.error("\nTEST FAILED:", error.message);
    process.exitCode = 1;

  } finally {
    if (connected) {
      // Delete only records created by this test.

      if (workflowIds.length > 0) {
        await Workflow.deleteMany({
          workflowId: { $in: workflowIds },
          partnerId: partnerA,
        });
      }

      if (ticketIds.length > 0) {
        await SupportTicket.deleteMany({
          ticketId: { $in: ticketIds },
          partnerId: { $in: [partnerA, partnerB] },
        });
      }

      await Transaction.deleteMany({
        transactionId: { $in: [transactionA, transactionB] },
        partnerId: { $in: [partnerA, partnerB] },
      });

      console.log("\nSynthetic test data cleaned up.");

      await mongoose.disconnect();
    }

    console.log("Database connection closed.");
  }
};

runTests();