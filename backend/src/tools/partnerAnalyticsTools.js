const Transaction = require("../models/Transaction");
const SupportTicket = require("../models/SupportTicket");

// 1. Get Transaction Summary
const getTransactionSummary = {
  name: "get_transaction_summary",
  description: "Get transaction summary for the authenticated partner.",

  execute: async ({ partnerId }) => {
    const summary = await Transaction.aggregate([
      { $match: { partnerId } },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalAmount: { $sum: "$amount" }
        }
      }
    ]);

    return { success: true, summary };
  }
};

// 2. Get Recent Transactions
const getRecentTransactions = {
  name: "get_recent_transactions",
  description: "Get recent transactions for the authenticated partner.",

  execute: async ({ partnerId, limit = 10 }) => {
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);

    const transactions = await Transaction.find({ partnerId })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .select("-__v");

    return { success: true, count: transactions.length, transactions };
  }
};

// 3. Search Transaction
const searchTransaction = {
  name: "search_transaction",
  description: "Search a transaction using its transaction ID.",

  execute: async ({ partnerId, transactionId }) => {
    if (!transactionId) {
      throw new Error("Transaction ID is required.");
    }

    const transaction = await Transaction.findOne({
      partnerId,
      transactionId: transactionId.trim()
    });

    if (!transaction) {
      return { success: false, message: "Transaction not found." };
    }

    return { success: true, transaction };
  }
};

// 4. Get Service Analytics
const getServiceAnalytics = {
  name: "get_service_analytics",
  description: "Get transaction analytics grouped by service type.",

  execute: async ({ partnerId }) => {
    const analytics = await Transaction.aggregate([
      { $match: { partnerId } },
      {
        $group: {
          _id: "$serviceType",
          totalTransactions: { $sum: 1 },
          totalAmount: { $sum: "$amount" },
          successfulTransactions: {
            $sum: { $cond: [{ $eq: ["$status", "SUCCESS"] }, 1, 0] }
          },
          failedTransactions: {
            $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] }
          }
        }
      }
    ]);

    return { success: true, analytics };
  }
};

// 5. Get Commission Summary
const getCommissionSummary = {
  name: "get_commission_summary",
  description: "Get total commission earned by the authenticated partner.",

  execute: async ({ partnerId }) => {
    const result = await Transaction.aggregate([
      { $match: { partnerId, status: "SUCCESS" } },
      {
        $group: {
          _id: null,
          totalCommission: { $sum: "$commission" },
          transactionCount: { $sum: 1 }
        }
      }
    ]);

    return {
      success: true,
      commissionSummary: result[0] || {
        totalCommission: 0,
        transactionCount: 0
      }
    };
  }
};

// 6. Get Support Ticket Summary
const getSupportTicketSummary = {
  name: "get_support_ticket_summary",
  description: "Get support ticket summary for the authenticated partner.",

  execute: async ({ partnerId }) => {
    const summary = await SupportTicket.aggregate([
      { $match: { partnerId } },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 }
        }
      }
    ]);

    return { success: true, summary };
  }
};

// Export all analytics tools
module.exports = [
  getTransactionSummary,
  getRecentTransactions,
  searchTransaction,
  getServiceAnalytics,
  getCommissionSummary,
  getSupportTicketSummary
];