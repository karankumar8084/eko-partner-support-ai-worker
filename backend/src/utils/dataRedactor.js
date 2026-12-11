const SENSITIVE_KEYS = [
  /password/i, /token/i, /secret/i, /api.?key/i,
  /authorization/i, /account.?number/i, /card.?number/i,
  /cvv/i, /email/i, /phone/i, /mobile/i, /bank.?account/i
];

const redactString = (value) => {
  let redacted = value;

  redacted = redacted.replace(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    "[REDACTED_EMAIL]"
  );

  redacted = redacted.replace(
    /(?<!\w)\+?[\d][\d\s().-]{8,}\d(?!\w)/g,
    (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 10 && digits.length <= 15
        ? "[REDACTED_PHONE]"
        : match;
    }
  );

  return redacted;
};

const redactSensitiveData = (data) => {
  if (data === null || data === undefined) return data;

  if (data instanceof Date) return data;

  if (typeof data === "string") return redactString(data);

  if (Array.isArray(data)) {
    return data.map(redactSensitiveData);
  }

  if (typeof data !== "object") return data;

  const redacted = {};

  for (const [key, value] of Object.entries(data)) {
    const isSensitive = SENSITIVE_KEYS.some((pattern) =>
      pattern.test(key)
    );

    redacted[key] = isSensitive
      ? "[REDACTED]"
      : redactSensitiveData(value);
  }

  return redacted;
};

module.exports = redactSensitiveData;
