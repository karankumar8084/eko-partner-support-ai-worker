const { z } = require("zod");

const toolSchemas = {
  verify_transaction: z.object({
    transactionId: z.string().trim().min(1),
  }).strict(),

  create_support_ticket: z.object({
    transactionId: z.string().trim().min(1).nullable().optional(),
    category: z.enum([
      "REFUND_QUERY",
      "COMPLAINT",
      "HUMAN_SUPPORT",
    ]),
    description: z.string().trim().min(1).max(2000),
  }).strict(),

  create_refund_workflow: z.object({
    transactionId: z.string().trim().min(1),
    amount: z.number().positive().finite(),
    ticketId: z.string().trim().min(1),
    originalTransactionStatus: z.enum([
      "SUCCESS",
      "FAILED",
      "PENDING",
    ]).optional(),
  }).strict(),

  get_transaction_summary: z.object({}).strict(),

  get_recent_transactions: z.object({
    limit: z.number().int().min(1).max(50).optional(),
  }).strict(),

  search_transaction: z.object({
    transactionId: z.string().trim().min(1),
  }).strict(),

  get_service_analytics: z.object({}).strict(),

  get_commission_summary: z.object({}).strict(),

  get_support_ticket_summary: z.object({}).strict(),
};

module.exports = toolSchemas;
