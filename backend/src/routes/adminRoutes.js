
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

const Workflow = require("../models/Workflow");
const RefundRequest = require("../models/RefundRequest");
const KnowledgeBase = require("../models/KnowledgeBase");
const ToolExecutionLog = require("../models/ToolExecutionLog");

const {
  addKnowledge,
} = require("../services/knowledgeBaseService");

const {
  generateEmbedding,
} = require("../services/embeddingService");

const {
  approveWorkflow,
  rejectWorkflow,
  resumeWorkflow,
} = require("../worker/workflowManager");

const executeWorkflow = require("../worker/workflowExecutor");

// ==========================================
// REFUND REQUEST STATUS SYNCHRONIZATION
// ==========================================

const syncRefundRequestStatus = async (
  workflowId,
  workflowStatus
) => {
  const statusMap = {
    WAITING_APPROVAL: "WAITING_APPROVAL",
    COMPLETED: "COMPLETED",
    FAILED: "FAILED",
    CANCELLED: "REJECTED",
    RUNNING: "PROCESSING",
    PENDING: "PROCESSING",
  };

  const refundStatus = statusMap[workflowStatus];

  if (!refundStatus) {
    return null;
  }

  return RefundRequest.findOneAndUpdate(
    { workflowId },
    {
      $set: {
        status: refundStatus,
      },
    },
    { new: true }
  );
};
// ==========================================
// ADMIN: GET ALL REFUND REQUESTS
// GET /api/admin/refunds
// ==========================================

router.get(
  "/refunds",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(
        100,
        Math.max(1, parseInt(req.query.limit, 10) || 10)
      );

      const { status, partnerId } = req.query;

      const filter = {};

      if (status) filter.status = status;
      if (partnerId) filter.partnerId = partnerId;

      const total = await RefundRequest.countDocuments(filter);

      const refunds = await RefundRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();

      return res.status(200).json({
        success: true,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
        refunds,
      });
    } catch (error) {
      console.error("Get Refund Requests Error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Unable to retrieve refund requests.",
      });
    }
  }
);

// ==========================================
// ADMIN APPROVE WORKFLOW
// POST /api/admin/workflows/:workflowId/approve
// ==========================================

router.post(
  "/workflows/:workflowId/approve",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { workflowId } = req.params;

      const workflow = await Workflow.findOne({ workflowId });

      if (!workflow) {
        return res.status(404).json({
          success: false,
          message: "Workflow not found.",
        });
      }

      const result = await approveWorkflow(
        workflowId,
        workflow.partnerId,
        req.partner.partnerId
      );

      const execution = await executeWorkflow(
        workflowId,
        workflow.partnerId
      );

      await syncRefundRequestStatus(
        workflowId,
        execution.status
      );

      return res.status(200).json({
        success: true,
        message: "Workflow approval processed successfully.",
        approval: result.approval,
        execution: {
          success: execution.success,
          status: execution.status,
          message: execution.message,
        },
      });

    } catch (error) {
      console.error("Admin Approval Error:", error.message);

      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  }
);

// ==========================================
// ADMIN REJECT WORKFLOW
// POST /api/admin/workflows/:workflowId/reject
// ==========================================

router.post(
  "/workflows/:workflowId/reject",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { workflowId } = req.params;
      const { reason } = req.body || {};

      if (
        typeof reason !== "string" ||
        !reason.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Rejection reason is required.",
        });
      }

      const workflow = await Workflow.findOne({ workflowId });

      if (!workflow) {
        return res.status(404).json({
          success: false,
          message: "Workflow not found.",
        });
      }

      const result = await rejectWorkflow(
        workflowId,
        workflow.partnerId,
        req.partner.partnerId,
        reason
      );

      await syncRefundRequestStatus(
        workflowId,
        "CANCELLED"
      );

      return res.status(200).json({
        success: true,
        message: "Workflow rejected successfully.",
        workflow: {
          workflowId: result.workflowId,
          status: result.status,
          approval: result.approval,
        },
      });

    } catch (error) {
      console.error("Admin Rejection Error:", error.message);

      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  }
);

// ==========================================
// ADMIN RESUME FAILED WORKFLOW
// POST /api/admin/workflows/:workflowId/resume
// ==========================================

router.post(
  "/workflows/:workflowId/resume",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { workflowId } = req.params;

      const workflow = await Workflow.findOne({
        workflowId,
        status: "FAILED",
      });

      if (!workflow) {
        return res.status(404).json({
          success: false,
          message: "Failed workflow not found.",
        });
      }

      const resumedWorkflow = await resumeWorkflow(
        workflowId,
        workflow.partnerId
      );

      const execution = await executeWorkflow(
        workflowId,
        workflow.partnerId
      );

      await syncRefundRequestStatus(
        workflowId,
        execution.status
      );

      return res.status(200).json({
        success: true,
        message: "Workflow resume attempted successfully.",
        workflow: {
          workflowId: resumedWorkflow.workflowId,
          resumeCount: resumedWorkflow.resumeCount,
        },
        execution: {
          success: execution.success,
          status: execution.status,
          message: execution.message,
        },
      });

    } catch (error) {
      console.error("Admin Resume Error:", error.message);

      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  }
);

// ==========================================
// ADMIN: GET ALL KNOWLEDGE BASE FAQs
// GET /api/admin/knowledge
// ==========================================

router.get(
  "/knowledge",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const faqs = await KnowledgeBase.find()
        .select("-embedding")
        .sort({ createdAt: -1 })
        .lean();

      return res.status(200).json({
        success: true,
        total: faqs.length,
        faqs,
      });

    } catch (error) {
      console.error("Get Knowledge Error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Unable to retrieve knowledge base.",
      });
    }
  }
);

// ==========================================
// ADMIN: ADD NEW FAQ
// POST /api/admin/knowledge
// ==========================================

router.post(
  "/knowledge",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { question, answer, category } = req.body || {};

      if (
        typeof question !== "string" ||
        typeof answer !== "string" ||
        typeof category !== "string" ||
        !question.trim() ||
        !answer.trim() ||
        !category.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Question, answer and category are required.",
        });
      }

      const existingFAQ = await KnowledgeBase.findOne({
        question: question.trim(),
      });

      if (existingFAQ) {
        return res.status(409).json({
          success: false,
          message: "An FAQ with this question already exists.",
        });
      }

      const faq = await addKnowledge(
        question.trim(),
        answer.trim(),
        category.trim()
      );

      return res.status(201).json({
        success: true,
        message: "Knowledge added successfully.",
        faq: {
          id: faq._id,
          question: faq.question,
          answer: faq.answer,
          category: faq.category,
          embeddingDimensions: faq.embedding.length,
        },
      });

    } catch (error) {
      console.error("Add Knowledge Error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Unable to add knowledge.",
      });
    }
  }
);

// ==========================================
// ADMIN: UPDATE FAQ
// PUT /api/admin/knowledge/:id
// ==========================================

router.put(
  "/knowledge/:id",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { question, answer, category } = req.body || {};

      const faq = await KnowledgeBase.findById(id);

      if (!faq) {
        return res.status(404).json({
          success: false,
          message: "FAQ not found.",
        });
      }

      if (
        (question !== undefined &&
          (typeof question !== "string" || !question.trim())) ||
        (answer !== undefined &&
          (typeof answer !== "string" || !answer.trim())) ||
        (category !== undefined &&
          (typeof category !== "string" || !category.trim()))
      ) {
        return res.status(400).json({
          success: false,
          message: "Provided FAQ fields must be non-empty strings.",
        });
      }

      const updatedQuestion =
        question !== undefined ? question.trim() : faq.question;

      const updatedAnswer =
        answer !== undefined ? answer.trim() : faq.answer;

      const updatedCategory =
        category !== undefined ? category.trim() : faq.category;

      if (updatedQuestion !== faq.question) {
        const duplicate = await KnowledgeBase.findOne({
          question: updatedQuestion,
          _id: { $ne: faq._id },
        });

        if (duplicate) {
          return res.status(409).json({
            success: false,
            message: "Another FAQ with this question already exists.",
          });
        }
      }

      // Regenerate embedding whenever FAQ content changes
      if (
        updatedQuestion !== faq.question ||
        updatedAnswer !== faq.answer
      ) {
        faq.embedding = await generateEmbedding(
          `${updatedQuestion}\n${updatedAnswer}`
        );
      }

      faq.question = updatedQuestion;
      faq.answer = updatedAnswer;
      faq.category = updatedCategory;

      await faq.save();

      return res.status(200).json({
        success: true,
        message: "FAQ updated successfully.",
        faq: {
          id: faq._id,
          question: faq.question,
          answer: faq.answer,
          category: faq.category,
          embeddingDimensions: faq.embedding.length,
        },
      });

    } catch (error) {
      console.error("Update Knowledge Error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Unable to update FAQ.",
      });
    }
  }
);

// ==========================================
// ADMIN: DEACTIVATE FAQ
// DELETE /api/admin/knowledge/:id
// ==========================================

router.delete(
  "/knowledge/:id",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const faq = await KnowledgeBase.findByIdAndUpdate(
        req.params.id,
        { isActive: false },
        { new: true }
      );

      if (!faq) {
        return res.status(404).json({
          success: false,
          message: "FAQ not found.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "FAQ deactivated successfully.",
        faqId: faq._id,
        isActive: faq.isActive,
      });

    } catch (error) {
      console.error("Delete Knowledge Error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Unable to deactivate FAQ.",
      });
    }
  }
);

// ==========================================
// ADMIN GET WORKFLOW HISTORY AND AUDIT LOGS
// GET /api/admin/workflows/:workflowId
// ==========================================

router.get(
  "/workflows/:workflowId",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { workflowId } = req.params;

      const workflow = await Workflow.findOne({
        workflowId,
      }).lean();

      if (!workflow) {
        return res.status(404).json({
          success: false,
          message: "Workflow not found.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Workflow history retrieved successfully.",

        workflow: {
          workflowId: workflow.workflowId,
          partnerId: workflow.partnerId,
          type: workflow.type,
          intent: workflow.intent,
          status: workflow.status,

          approval: workflow.approval,

          steps: workflow.steps,

          currentStep: workflow.currentStep,
          resumeCount: workflow.resumeCount,

          auditLogs: (workflow.auditLogs || []).sort(
            (a, b) =>
              new Date(a.timestamp) - new Date(b.timestamp)
          ),

          error: workflow.error,
          startedAt: workflow.startedAt,
          completedAt: workflow.completedAt,

          createdAt: workflow.createdAt,
          updatedAt: workflow.updatedAt,
        },
      });

    } catch (error) {
      console.error("Workflow History Error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Unable to retrieve workflow history.",
      });
    }
  }
);

// ==========================================
// ADMIN: GET TOOL EXECUTION HISTORY
// GET /api/admin/tool-executions
// ==========================================

router.get(
  "/tool-executions",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const page = Math.max(
        1,
        parseInt(req.query.page, 10) || 1
      );

      const limit = Math.min(
        100,
        Math.max(
          1,
          parseInt(req.query.limit, 10) || 10
        )
      );

      const { status, toolName, partnerId } = req.query;

      const filter = {};

      if (status) {
        if (
          ![
            "STARTED",
            "SUCCESS",
            "FAILED",
            "TIMED_OUT",
          ].includes(status)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid status filter.",
          });
        }

        filter.status = status;
      }

      if (toolName) {
        filter.toolName = toolName;
      }

      if (partnerId) {
        filter.partnerId = partnerId;
      }

      const total = await ToolExecutionLog.countDocuments(filter);

      const logs = await ToolExecutionLog.find(filter)
        .select("-input -result")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();

      return res.status(200).json({
        success: true,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
        logs,
      });

    } catch (error) {
      console.error(
        "Tool Execution History Error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message: "Unable to retrieve tool execution history.",
      });
    }
  }
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
