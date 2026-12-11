const SupportTicket = require("../models/SupportTicket");
const Transaction = require("../models/Transaction");

// ==========================================
// TICKET TOOL
// ==========================================

const createSupportTicket = async ({
  partnerId,
  transactionId = null,
  category,
  description,
}) => {
  if (!partnerId || typeof partnerId !== "string") {
    throw new Error("Valid partner ID is required.");
  }

  const allowedCategories = [
    "REFUND_QUERY",
    "COMPLAINT",
    "HUMAN_SUPPORT",
  ];

  if (!allowedCategories.includes(category)) {
    throw new Error("Invalid ticket category.");
  }

  if (
    !description ||
    typeof description !== "string" ||
    !description.trim()
  ) {
    throw new Error("Ticket description is required.");
  }

  // Verify transaction ownership if provided
  if (transactionId !== null) {
    if (
      typeof transactionId !== "string" ||
      !transactionId.trim()
    ) {
      throw new Error("Invalid transaction ID.");
    }

    const transaction = await Transaction.findOne({
      transactionId: transactionId.trim(),
      partnerId,
    }).lean();

    if (!transaction) {
      throw new Error("Transaction not found or access denied.");
    }
  }

  const ticket = await SupportTicket.create({
    ticketId: `TKT-${Date.now()}`,
    partnerId,
    transactionId: transactionId
      ? transactionId.trim()
      : null,
    category,
    description: description.trim(),
    status: "OPEN",
  });

  return {
    ticketId: ticket.ticketId,
    category: ticket.category,
    status: ticket.status,
    created: true,
  };
};

module.exports = {
  name: "create_support_ticket",
  description: "Creates a support ticket for an authenticated partner.",
  execute: createSupportTicket,
};