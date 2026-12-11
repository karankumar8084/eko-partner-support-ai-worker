// ==========================================
// EKO PARTNER SUPPORT AI TOOL DEFINITIONS
// ==========================================

const tools = [
  // 1. VERIFY TRANSACTION
  {
    type: "function",
    function: {
      name: "verify_transaction",
      description:
        "Verify a transaction belonging to the authenticated partner.",
      parameters: {
        type: "object",
        properties: {
          transactionId: {
            type: "string",
            description: "Transaction ID to verify."
          }
        },
        required: ["transactionId"],
        additionalProperties: false
      }
    }
  },

  // 2. CREATE SUPPORT TICKET
  {
    type: "function",
    function: {
      name: "create_support_ticket",
      description:
        "Create a support ticket for the authenticated partner.",
      parameters: {
        type: "object",
        properties: {
          transactionId: {
            type: ["string", "null"],
            description: "Related transaction ID, if available."
          },
          category: {
            type: "string",
            enum: [
              "REFUND_QUERY",
              "COMPLAINT",
              "HUMAN_SUPPORT"
            ]
          },
          description: {
            type: "string",
            description: "Detailed description of the support issue."
          }
        },
        required: ["category", "description"],
        additionalProperties: false
      }
    }
  },

  // 3. CREATE REFUND WORKFLOW
  {
    type: "function",
    function: {
      name: "create_refund_workflow",
      description:
        "Create a refund workflow after validating the transaction and support ticket. Admin approval is required.",
      parameters: {
        type: "object",
        properties: {
          transactionId: {
            type: "string",
            description: "Original transaction ID."
          },
          amount: {
            type: "number",
            description: "Original transaction amount."
          },
          ticketId: {
            type: "string",
            description: "Existing refund support ticket ID."
          },
          originalTransactionStatus: {
            type: "string",
            enum: ["SUCCESS", "FAILED", "PENDING"],
            description: "Original transaction status."
          }
        },
        required: [
          "transactionId",
          "amount",
          "ticketId"
        ],
        additionalProperties: false
      }
    }
  },

  // 4. TRANSACTION SUMMARY
  {
    type: "function",
    function: {
      name: "get_transaction_summary",
      description:
        "Get total transaction statistics for the authenticated partner.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false
      }
    }
  },

  // 5. RECENT TRANSACTIONS
  {
    type: "function",
    function: {
      name: "get_recent_transactions",
      description:
        "Retrieve recent transactions of the authenticated partner.",
      parameters: {
        type: "object",
        properties: {
          limit: {
            type: "integer",
            description: "Number of transactions to retrieve. Maximum 50."
          }
        },
        required: [],
        additionalProperties: false
      }
    }
  },

  // 6. SEARCH TRANSACTION
  {
    type: "function",
    function: {
      name: "search_transaction",
      description:
        "Search for a specific transaction using its transaction ID.",
      parameters: {
        type: "object",
        properties: {
          transactionId: {
            type: "string",
            description: "Transaction ID to search."
          }
        },
        required: ["transactionId"],
        additionalProperties: false
      }
    }
  },

  // 7. SERVICE ANALYTICS
  {
    type: "function",
    function: {
      name: "get_service_analytics",
      description:
        "Get transaction analytics grouped by service type.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false
      }
    }
  },

  // 8. COMMISSION SUMMARY
  {
    type: "function",
    function: {
      name: "get_commission_summary",
      description:
        "Get total commission earned from successful transactions.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false
      }
    }
  },

  // 9. SUPPORT TICKET SUMMARY
  {
    type: "function",
    function: {
      name: "get_support_ticket_summary",
      description:
        "Get support ticket statistics including open, in-progress and resolved tickets.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false
      }
    }
  }
];

module.exports = {
  tools
};