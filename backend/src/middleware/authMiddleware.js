const jwt = require("jsonwebtoken");
const Partner = require("../models/Partner");

const authMiddleware = async (req, res, next) => {
  try {
    // 1. Check Authorization Header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Access token is required.",
      });
    }

    // 2. Check JWT Secret
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Server configuration error.",
      });
    }

    // 3. Extract Token
    const token = authHeader.split(" ")[1];

    // 4. Verify JWT
    let decoded;

    try {
      decoded = jwt.verify(
        token,
        process.env.JWT_SECRET,
        { algorithms: ["HS256"] }
      );
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired access token.",
      });
    }

    // 5. Validate Token Payload
    if (!decoded.partnerId) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload.",
      });
    }

    // 6. Fetch Current User from Database
    const partner = await Partner.findOne({
      partnerId: decoded.partnerId,
    }).select("partnerId role");

    if (!partner) {
      return res.status(401).json({
        success: false,
        message: "Account not found.",
      });
    }

    // 7. Attach Current User Details
    req.partner = {
      partnerId: partner.partnerId,
      role: partner.role,
    };

    // 8. Continue
    next();

  } catch (error) {
    console.error("Authentication Error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Authentication failed.",
    });
  }
};

module.exports = authMiddleware;