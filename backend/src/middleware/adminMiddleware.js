// ==========================================
// ADMIN ROLE AUTHORIZATION MIDDLEWARE
// ==========================================

const adminMiddleware = (req, res, next) => {
  try {
    // Check authenticated user
    if (!req.partner) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    // Check ADMIN role
    if (req.partner.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Admin access is required.",
      });
    }

    // Allow admin access
    next();

  } catch (error) {
    console.error("Admin Authorization Error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Authorization failed.",
    });
  }
};

module.exports = adminMiddleware;