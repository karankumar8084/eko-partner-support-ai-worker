const extractTransactionId = (message) => {
  if (typeof message !== "string" || !message.trim()) {
    return null;
  }

  const patterns = [
    /\bTXN[-_]?\d{4,}\b/i,
    /\bEKO-PARTNER-\d+-\d+\b/i,
  ];

  for (const pattern of patterns) {
    const match = message.match(pattern);

    if (match) {
      return match[0].toUpperCase();
    }
  }

  return null;
};

module.exports = extractTransactionId;