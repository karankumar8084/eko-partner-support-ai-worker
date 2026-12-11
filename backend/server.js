
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const connectDB = require("./src/config/database");

// Import Models
const RefundRequest = require("./src/models/RefundRequest");

// Import Routes
const transactionRoutes = require("./src/routes/transactionRoutes");
const workerRoutes = require("./src/routes/workerRoutes");
const ticketRoutes = require("./src/routes/ticketRoutes");
const authRoutes = require("./src/routes/authRoutes");
const adminRoutes = require("./src/routes/adminRoutes");

// Import Workflow Recovery
const {
  recoverStaleWorkflows,
} = require("./src/worker/workflowRecovery");

const app = express();

// ==========================================
// GLOBAL MIDDLEWARE
// ==========================================

app.use(cors());
app.use(express.json({ limit: "100kb" }));

// ==========================================
// API ROUTES
// ==========================================

app.use("/api/transactions", transactionRoutes);
app.use("/api/worker", workerRoutes);
app.use("/api/tickets", ticketRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);

// ==========================================
// HOME ROUTE
// ==========================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Eko Partner Support AI Worker API is running!",
    status: "success",
    database: "MongoDB",
    features: [
      "Transaction Management",
      "AI Support Worker",
      "Support Ticket Management",
      "Authentication",
      "Workflow Management",
      "Admin Approval System",
      "Workflow Crash Recovery",
      "Duplicate Refund Protection",
    ],
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      message:
        "Request payload is too large. Maximum allowed size is 100KB.",
    });
  }

  console.error("Server Error:", err.message);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
});

// ==========================================
// SERVER CONFIGURATION
// ==========================================

const PORT = process.env.PORT || 5000;

// ==========================================
// START SERVER
// ==========================================

const startServer = async () => {
  try {
    // STEP 1: Connect MongoDB
    await connectDB();

    console.log("MongoDB connected successfully!");

    // STEP 2: Initialize RefundRequest unique indexes
    await RefundRequest.init();

    console.log(
      "RefundRequest indexes initialized successfully!"
    );

    // STEP 3: Recover interrupted workflows
    console.log("Starting workflow recovery...");

    const recoveredCount = await recoverStaleWorkflows();

    console.log(
      `Workflow recovery finished. Recovered: ${recoveredCount}`
    );

    // STEP 4: Start Express Server
    app.listen(PORT, () => {
      console.log("================================");
      console.log("EKO SUPPORT AI WORKER");
      console.log("================================");
      console.log(`Server running on port ${PORT}`);
      console.log("MongoDB connected successfully!");
      console.log("RefundRequest indexes initialized!");
      console.log("Admin API registered successfully!");
      console.log("Workflow recovery registered successfully!");
      console.log("================================");
    });

  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

// ==========================================
// INITIALIZE SERVER
// ==========================================

startServer();
