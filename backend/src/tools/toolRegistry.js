const transactionTool = require("./transactionTool");
const ticketTool = require("./ticketTool");
const workflowTool = require("./workflowTool");
const partnerAnalyticsTools = require("./partnerAnalyticsTools");

// All registered tools
const allTools = [
  transactionTool,
  ticketTool,
  workflowTool,
  ...partnerAnalyticsTools
];

// Explicit role permissions
const TOOL_PERMISSIONS = {
  verify_transaction: ["PARTNER", "ADMIN"],
  create_support_ticket: ["PARTNER", "ADMIN"],
  create_refund_workflow: ["PARTNER", "ADMIN"],
  get_transaction_summary: ["PARTNER", "ADMIN"],
  get_recent_transactions: ["PARTNER", "ADMIN"],
  search_transaction: ["PARTNER", "ADMIN"],
  get_service_analytics: ["PARTNER", "ADMIN"],
  get_commission_summary: ["PARTNER", "ADMIN"],
  get_support_ticket_summary: ["PARTNER", "ADMIN"]
};

const tools = {};

for (const tool of allTools) {
  if (!tool || !tool.name || typeof tool.execute !== "function") {
    throw new Error("Invalid tool configuration.");
  }

  if (tools[tool.name]) {
    throw new Error(`Duplicate tool registered: ${tool.name}`);
  }

  const allowedRoles = TOOL_PERMISSIONS[tool.name];

  if (!allowedRoles) {
    throw new Error(`Missing permissions for tool: ${tool.name}`);
  }

  tools[tool.name] = {
    ...tool,
    allowedRoles
  };
}

// Get tool
const getTool = (toolName) => {
  const tool = tools[toolName];

  if (!tool) {
    throw new Error(`Tool not found: ${toolName}`);
  }

  return tool;
};

// Get available tools
const getAvailableTools = (role = "PARTNER") => {
  return Object.values(tools)
    .filter((tool) => tool.allowedRoles.includes(role))
    .map((tool) => ({
      name: tool.name,
      description: tool.description
    }));
};

module.exports = {
  getTool,
  getAvailableTools
};