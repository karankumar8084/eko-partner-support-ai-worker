
const Transaction = require("../models/Transaction");
const SupportTicket = require("../models/SupportTicket");
const Workflow = require("../models/Workflow");
const RefundRequest = require("../models/RefundRequest");

const {
  createWorkflow,
  startWorkflow,
} = require("../worker/workflowManager");

const executeWorkflow = require("../worker/workflowExecutor");

// ==========================================
// FIND EXISTING REFUND WORKFLOW
// ==========================================

const findExistingRefundWorkflow = async (
  partnerId,
  transactionId
) => {
  return Workflow.findOne({
    partnerId,
    type: "REFUND_REQUEST",
    status: {
      $in: [
        "PENDING",
        "RUNNING",
        "WAITING_APPROVAL",
        "FAILED",
      ],
    },
    $or: [
      { transactionId },
      { "input.transactionId": transactionId },
    ],
  }).sort({ createdAt: -1 });
};

// ==========================================
// CREATE OR CLAIM REFUND REQUEST
// ==========================================

const claimRefundRequest = async ({
  partnerId,
  transactionId,
  ticketId,
}) => {
  try {
    // First, check whether a refund request already exists.
    let refundRequest = await RefundRequest.findOne({
      partnerId,
      transactionId,
    });

    if (refundRequest) {
      // Allow retry only for previously failed or rejected requests.
      if (
        ["FAILED", "REJECTED"].includes(refundRequest.status)
      ) {
        const updatedRequest = await RefundRequest.findOneAndUpdate(
          {
            _id: refundRequest._id,
            status: refundRequest.status,
          },
          {
            $set: {
              status: "PROCESSING",
              ticketId,
              workflowId: null,
            },
          },
          {
            new: true,
          }
        );

        if (updatedRequest) {
          return {
            claimed: true,
            refundRequest: updatedRequest,
          };
        }

        // Another request changed the record concurrently.
        refundRequest = await RefundRequest.findOne({
          partnerId,
          transactionId,
        });

        return {
          claimed: false,
          refundRequest,
        };
      }

      return {
        claimed: false,
        refundRequest,
      };
    }

    // Create a unique refund request.
    refundRequest = await RefundRequest.create({
      partnerId,
      transactionId,
      ticketId,
      status: "PROCESSING",
    });

    return {
      claimed: true,
      refundRequest,
    };

  } catch (error) {
    // MongoDB duplicate-key error means another request
    // already created the refund request.
    if (error.code === 11000) {
      const existingRequest = await RefundRequest.findOne({
        partnerId,
        transactionId,
      });

      return {
        claimed: false,
        refundRequest: existingRequest,
      };
    }

    throw error;
  }
};

// ==========================================
// REFUND WORKFLOW TOOL
// ==========================================

const createRefundWorkflow = async ({
  partnerId,
  transactionId,
  amount,
  ticketId,
  originalTransactionStatus,
}) => {
  let claimedRequest = null;

  try {
    // STEP 1: Validate partner
    if (!partnerId || typeof partnerId !== "string") {
      throw new Error("Valid partner ID is required.");
    }

    if (!transactionId || !ticketId) {
      throw new Error("Required workflow information is missing.");
    }

    if (typeof amount !== "number" || amount <= 0) {
      throw new Error("Valid transaction amount is required.");
    }

    // STEP 2: Verify transaction ownership
    const transaction = await Transaction.findOne({
      transactionId,
      partnerId,
    }).lean();

    if (!transaction) {
      throw new Error("Transaction not found or access denied.");
    }

    if (transaction.amount !== amount) {
      throw new Error("Transaction amount mismatch.");
    }

    // STEP 3: Verify support ticket
    const ticket = await SupportTicket.findOne({
      ticketId,
      partnerId,
      transactionId,
      category: "REFUND_QUERY",
    }).lean();

    if (!ticket) {
      throw new Error("Valid refund support ticket not found.");
    }

    // STEP 4: Check legacy active workflow
    const existingWorkflow = await findExistingRefundWorkflow(
      partnerId,
      transactionId
    );

    if (existingWorkflow) {
      return {
        workflowId: existingWorkflow.workflowId,
        ticketId: existingWorkflow.input?.ticketId || ticketId,
        status: existingWorkflow.status,
        success: true,
        duplicate: true,
        message:
          "An active refund workflow already exists.",
      };
    }

    // STEP 5: Atomically claim refund request
    const claim = await claimRefundRequest({
      partnerId,
      transactionId,
      ticketId,
    });

    if (!claim.claimed) {
      const existingRequest = claim.refundRequest;

      if (!existingRequest) {
        throw new Error(
          "Unable to verify the existing refund request."
        );
      }

      return {
        workflowId: existingRequest.workflowId,
        ticketId: existingRequest.ticketId,
        status: existingRequest.status,
        success: true,
        duplicate: true,
        message:
          "A refund request already exists for this transaction.",
      };
    }

    claimedRequest = claim.refundRequest;

    // STEP 6: Create durable workflow
    const workflow = await createWorkflow({
      partnerId,
      type: "REFUND_REQUEST",
      intent: "REFUND_QUERY",
      input: {
        transactionId,
        amount,
        ticketId,
        originalTransactionStatus:
          originalTransactionStatus || transaction.status,
      },
      steps: [
        "VERIFY_TRANSACTION",
        "SIMULATE_REFUND",
      ],
    });

    workflow.transactionId = transactionId;

    // Mandatory admin approval
    workflow.approval.required = true;

    await workflow.save();

    // STEP 7: Update refund request record
    claimedRequest.workflowId = workflow.workflowId;
    await claimedRequest.save();

    // STEP 8: Start workflow
    await startWorkflow(workflow.workflowId, partnerId);

    // STEP 9: Execute workflow
    const execution = await executeWorkflow(
      workflow.workflowId,
      partnerId
    );

    // STEP 10: Synchronize refund request status
    await RefundRequest.updateOne(
      {
        _id: claimedRequest._id,
      },
      {
        $set: {
          status:
            execution.status === "WAITING_APPROVAL"
              ? "WAITING_APPROVAL"
              : execution.status === "COMPLETED"
              ? "COMPLETED"
              : execution.status === "FAILED"
              ? "FAILED"
              : "PROCESSING",
        },
      }
    );

    return {
      workflowId: workflow.workflowId,
      ticketId,
      status: execution.status,
      success: execution.success,
      duplicate: false,
      message: execution.message,
    };

  } catch (error) {
    // Mark claimed request as failed if processing fails.
    if (claimedRequest) {
      await RefundRequest.updateOne(
        {
          _id: claimedRequest._id,
          status: "PROCESSING",
        },
        {
          $set: {
            status: "FAILED",
          },
        }
      );
    }

    throw error;
  }
};

// ==========================================
// EXPORT
// ==========================================

module.exports = {
  name: "create_refund_workflow",
  description:
    "Creates a verified refund workflow requiring admin approval.",
  execute: createRefundWorkflow,
};
