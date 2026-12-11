
const Transaction = require("../models/Transaction");

// ==========================================
// TRANSACTION TOOL
// INPUT VALIDATION + PARTNER SECURITY
// ==========================================

const verifyTransaction = async ({ transactionId, partnerId }) => {
  // 1. Validate transaction ID
  if (
    typeof transactionId !== "string" ||
    !/^(?:TXN[A-Za-z0-9]{4,20}|EKO-PARTNER-\d+-\d+)$/i.test(
      transactionId.trim()
    )
  ) {
    throw new Error("Invalid transaction ID format.");
  }

  // 2. Validate partner authentication
  if (
    typeof partnerId !== "string" ||
    !partnerId.trim()
  ) {
    throw new Error(
      "Partner authentication is required."
    );
  }

  const cleanTransactionId = transactionId.trim();
  const cleanPartnerId = partnerId.trim();

  // 3. Fetch only the authenticated partner's transaction
  const transaction = await Transaction.findOne({
    transactionId: cleanTransactionId,
    partnerId: cleanPartnerId,
  }).lean();

  // 4. Handle missing transaction
  if (!transaction) {
    throw new Error(
      "Transaction not found or access denied."
    );
  }

  // 5. Validate transaction amount
  if (
    typeof transaction.amount !== "number" ||
    !Number.isFinite(transaction.amount) ||
    transaction.amount < 0
  ) {
    throw new Error("Invalid transaction amount.");
  }

  // 6. Validate transaction status
  const allowedStatuses = [
    "SUCCESS",
    "FAILED",
    "PENDING",
  ];

  if (!allowedStatuses.includes(transaction.status)) {
    throw new Error("Invalid transaction status.");
  }

  // 7. Return verified transaction
  return {
    transactionId: transaction.transactionId,
    amount: transaction.amount,
    status: transaction.status,
    verified: true,
  };
};

// ==========================================
// EXPORT TOOL
// ==========================================

module.exports = {
  name: "verify_transaction",
  description:
    "Verifies a transaction belonging to an authenticated partner.",
  execute: verifyTransaction,
};
