
const { executeTool } = require("../tools/toolExecutor");

/**
 * Handles AI tool calls securely.
 *
 * @param {Array} toolCalls
 * @param {string} partnerId
 * @param {string} role
 * @returns {Promise<Array>}
 */

async function handleToolCalls(toolCalls, partnerId, role) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) {
    return [];
  }

  if (!partnerId || !role) {
    throw new Error("Authenticated partner context is required.");
  }

  const results = [];

  for (const toolCall of toolCalls) {
    try {
      const toolName = toolCall.function.name;

      let args = {};

      try {
        args = JSON.parse(
          toolCall.function.arguments || "{}"
        );
      } catch (parseError) {
        results.push({
          tool_call_id: toolCall.id,
          role: "tool",
          content: JSON.stringify({
            success: false,
            error: "Invalid tool arguments provided by AI.",
          }),
        });

        continue;
      }

      // Pass authenticated context object
      const result = await executeTool(
        toolName,
        args,
        {
          partnerId,
          role,
        }
      );

      results.push({
        tool_call_id: toolCall.id,
        role: "tool",
        content: JSON.stringify(result),
      });

    } catch (error) {
      console.error("Tool handler error:", error.message);

      results.push({
        tool_call_id: toolCall.id,
        role: "tool",
        content: JSON.stringify({
          success: false,
          error: "Tool execution failed.",
        }),
      });
    }
  }

  return results;
}

module.exports = {
  handleToolCalls,
};
