const classifyIntent = (message) => {
  const text = message.toLowerCase().trim();

  // 1. Refund status queries
  if (
    text.includes("refund") &&
    (
      text.includes("status") ||
      text.includes("where is") ||
      text.includes("track") ||
      text.includes("tracking") ||
      text.includes("already processed") ||
      text.includes("when will") ||
      text.includes("received") ||
      text.includes("credited")
    )
  ) {
    return "REFUND_STATUS_QUERY";
  }

  // 2. Refund policy and information queries
  if (
    text.includes("refund") &&
    (
      text.includes("policy") ||
      text.includes("eligible") ||
      text.includes("approval") ||
      text.includes("approved") ||
      text.includes("process") ||
      text.includes("review") ||
      text.includes("how long")
    )
  ) {
    return "UNKNOWN";
  }

  // 3. New refund requests
  if (
    text.includes("refund") ||
    text.includes("money back") ||
    text.includes("return my money")
  ) {
    return "REFUND_QUERY";
  }

  // 4. Human support
  if (
    text.includes("agent") ||
    text.includes("human support") ||
    text.includes("support team")
  ) {
    return "HUMAN_SUPPORT";
  }

  // 5. Complaints
  if (
    text.includes("complaint") ||
    text.includes("problem") ||
    text.includes("issue")
  ) {
    return "COMPLAINT";
  }

  // 6. Transaction queries
  if (
    text.includes("transaction") ||
    text.includes("payment") ||
    text.includes("pending") ||
    text.includes("failed") ||
    text.includes("success") ||
    text.includes("status")
  ) {
    return "TRANSACTION_QUERY";
  }

  return "UNKNOWN";
};

module.exports = classifyIntent;