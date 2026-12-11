const crypto = require("crypto");
const IdempotencyRecord = require("../models/IdempotencyRecord");

// ==========================================
// RESERVE IDEMPOTENCY KEY
// ==========================================

const reserveIdempotencyKey = async ({
  partnerId,
  idempotencyKey,
  request,
}) => {
  if (
    typeof idempotencyKey !== "string" ||
    !/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)
  ) {
    throw new Error("A valid Idempotency-Key header is required.");
  }

  const requestHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(request))
    .digest("hex");

  try {
    const record = await IdempotencyRecord.create({
      partnerId,
      idempotencyKey,
      requestHash,
      status: "PROCESSING",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    return {
      isNew: true,
      record,
    };

  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
  }

  const existingRecord = await IdempotencyRecord.findOne({
    partnerId,
    idempotencyKey,
  });

  if (!existingRecord) {
    throw new Error("Unable to retrieve idempotency record.");
  }

  if (existingRecord.requestHash !== requestHash) {
    return {
      conflict: true,
      message: "Idempotency key was already used for a different request.",
    };
  }

  if (existingRecord.status === "COMPLETED") {
    return {
      replay: true,
      response: existingRecord.response,
      statusCode: existingRecord.statusCode,
    };
  }

  return {
    processing: true,
    message: "This request is already being processed.",
  };
};

// ==========================================
// COMPLETE IDEMPOTENCY RECORD
// ==========================================

const completeIdempotencyKey = async (
  recordId,
  response,
  statusCode
) => {
  return IdempotencyRecord.findByIdAndUpdate(
    recordId,
    {
      status: "COMPLETED",
      response,
      statusCode,
    },
    { new: true }
  );
};

module.exports = {
  reserveIdempotencyKey,
  completeIdempotencyKey,
};