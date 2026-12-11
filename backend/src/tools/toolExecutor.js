const toolRegistry = require("./toolRegistry");
const ToolExecutionLog = require("../models/ToolExecutionLog");
const toolSchemas = require("./toolSchemas");
const redactSensitiveData = require("../utils/dataRedactor");

// ==========================================
// TOOL REGISTRY VALIDATION
// ==========================================

if (typeof toolRegistry.getTool !== "function") {
  throw new Error(
    "Tool registry error: getTool function is not exported correctly."
  );
}

const getTool = toolRegistry.getTool;

// ==========================================
// CONTROLLED TOOL EXECUTOR
// ROLE AUTHORIZATION + VALIDATION + AUDIT
// TIMEOUT + RETRY + DATA REDACTION
// ==========================================

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

// ==========================================
// SAFE ERROR MESSAGE
// ==========================================

const getSafeErrorMessage = (error) => {
  return redactSensitiveData(
    error?.message || "An unexpected error occurred."
  );
};

// ==========================================
// RETRYABLE ERROR CHECK
// ==========================================

const isRetryableError = (error) => {
  const retryableCodes = [
    "TOOL_TIMEOUT",
    "ECONNRESET",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "MongoNetworkError",
    "MongoServerSelectionError",
    "MongoNetworkTimeoutError",
  ];

  return (
    retryableCodes.includes(error.code) ||
    [
      6,
      7,
      89,
      91,
      189,
      9001,
      11600,
      11602,
    ].includes(error.code)
  );
};

// ==========================================
// WAIT FUNCTION
// ==========================================

const wait = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

// ==========================================
// EXECUTE TOOL WITH TIMEOUT
// ==========================================

const executeWithTimeout = async (
  tool,
  input,
  partnerId,
  timeoutMs
) => {
  let timeoutId;

  try {
    const executionPromise = Promise.resolve().then(() =>
      tool.execute({
        ...input,
        partnerId,
      })
    );

    const timeoutPromise = new Promise((resolve, reject) => {
      timeoutId = setTimeout(() => {
        const error = new Error(
          `Tool execution timed out after ${timeoutMs} ms.`
        );

        error.code = "TOOL_TIMEOUT";

        reject(error);
      }, timeoutMs);
    });

    return await Promise.race([
      executionPromise,
      timeoutPromise,
    ]);

  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
};

// ==========================================
// MAIN TOOL EXECUTOR
// ==========================================

const executeTool = async (
  toolName,
  input,
  context = {}
) => {
  const parentExecutionId = `TOOL-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const timeoutMs =
    Number(process.env.TOOL_TIMEOUT_MS) || 10000;

  try {
    // 1. Validate input object
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input)
    ) {
      throw new Error("Invalid tool input.");
    }

    // 2. Validate authenticated partner
    if (
      !context.partnerId ||
      typeof context.partnerId !== "string" ||
      !context.partnerId.trim()
    ) {
      throw new Error(
        "Authenticated partner context is required."
      );
    }

    // 3. Validate authenticated role
    if (
      !context.role ||
      typeof context.role !== "string"
    ) {
      throw new Error(
        "Authenticated user role is required."
      );
    }

    // 4. Get registered tool
    const tool = getTool(toolName);

    // 5. Validate tool permissions
    if (
      !Array.isArray(tool.allowedRoles) ||
      !tool.allowedRoles.includes(context.role)
    ) {
      throw new Error(
        `Access denied: ${context.role} cannot execute ${toolName}.`
      );
    }

    // 6. Validate tool input schema using Zod
    const schema = toolSchemas[toolName];

    if (!schema) {
      throw new Error(
        `Input schema not defined for tool: ${toolName}`
      );
    }

    const validation = schema.safeParse(input);

    if (!validation.success) {
      const error = new Error(
        "Invalid tool arguments."
      );

      error.code = "INVALID_TOOL_INPUT";

      error.details = validation.error.issues.map(
        (issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })
      );

      throw error;
    }

    // Use validated input only
    input = validation.data;

    console.log("TOOL INPUT VALIDATED:", {
      toolName,
    });

    // 7. Retry only read-only transaction verification
    const retryAllowed =
      toolName === "verify_transaction";

    const maxAttempts = retryAllowed
      ? MAX_ATTEMPTS
      : 1;

    // ======================================
    // RETRY LOOP
    // ======================================

    for (
      let attempt = 1;
      attempt <= maxAttempts;
      attempt++
    ) {
      const executionId =
        `${parentExecutionId}-ATTEMPT-${attempt}`;

      const startedAt = new Date();

      let auditLog;

      try {
        // 8. Create audit record
        auditLog = await ToolExecutionLog.create({
          executionId,
          parentExecutionId,
          attemptNumber: attempt,
          toolName,
          partnerId: context.partnerId,
          role: context.role,
          status: "STARTED",
          input: redactSensitiveData(input),
          startedAt,
        });

        console.log("TOOL EXECUTION STARTED:", {
          executionId,
          attempt,
          maxAttempts,
          role: context.role,
        });

        // 9. Execute tool with timeout
        const result = await executeWithTimeout(
          tool,
          input,
          context.partnerId,
          timeoutMs
        );

        // 10. Save success
        const completedAt = new Date();

        auditLog.status = "SUCCESS";

        auditLog.result =
          redactSensitiveData(result);

        auditLog.durationMs =
          completedAt - startedAt;

        auditLog.completedAt = completedAt;

        await auditLog.save();

        console.log("TOOL EXECUTION COMPLETED:", {
          executionId,
          attempt,
        });

        // Return original result to application
        return {
          success: true,
          executionId,
          parentExecutionId,
          toolName,
          result,
          attempts: attempt,
        };

      } catch (error) {
        const completedAt = new Date();

        const retryable =
          retryAllowed &&
          isRetryableError(error) &&
          attempt < maxAttempts;

        const safeErrorMessage =
          getSafeErrorMessage(error);

        // 11. Save failure or timeout
        if (auditLog) {
          auditLog.status =
            error.code === "TOOL_TIMEOUT"
              ? "TIMED_OUT"
              : "FAILED";

          auditLog.error = safeErrorMessage;

          auditLog.durationMs =
            completedAt - startedAt;

          auditLog.completedAt = completedAt;

          try {
            await auditLog.save();

          } catch (auditError) {
            console.error(
              "AUDIT LOG SAVE FAILED:",
              getSafeErrorMessage(auditError)
            );

            return {
              success: false,
              executionId,
              parentExecutionId,
              toolName,
              error:
                "Unable to save tool execution audit log.",
              attempts: attempt,
            };
          }
        }

        console.error("TOOL EXECUTION FAILED:", {
          executionId,
          attempt,
          error: safeErrorMessage,
          retryable,
        });

        // 12. Stop if retry is not allowed
        if (!retryable) {
          return {
            success: false,
            executionId,
            parentExecutionId,
            toolName,
            error: safeErrorMessage,
            details: error.details
              ? redactSensitiveData(error.details)
              : undefined,
            timedOut:
              error.code === "TOOL_TIMEOUT",
            attempts: attempt,
          };
        }

        // 13. Retry delay
        const delay =
          RETRY_DELAY_MS * attempt;

        console.log(
          `Retrying ${toolName} in ${delay} ms...`
        );

        await wait(delay);
      }
    }

  } catch (error) {
    console.error(
      "TOOL EXECUTOR ERROR:",
      getSafeErrorMessage(error)
    );

    return {
      success: false,
      parentExecutionId,
      toolName,
      error: getSafeErrorMessage(error),
      details: error.details
        ? redactSensitiveData(error.details)
        : undefined,
      attempts: 0,
    };
  }
};

// ==========================================
// EXPORT
// ==========================================

module.exports = {
  executeTool,
};