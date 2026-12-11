const dotenv = require("dotenv");
dotenv.config();

const mongoose = require("mongoose");
const connectDB = require("../config/database");
const KnowledgeBase = require("../models/KnowledgeBase");
const { generateEmbedding } = require("../services/embeddingService");

const sampleFAQs = [
  {
    question: "How can I check my transaction status?",
    answer:
      "You can check your transaction status using your transaction ID through the transaction support system.",
    category: "TRANSACTION",
  },
  {
    question: "How can I raise a support ticket?",
    answer:
      "You can raise a support ticket by describing your issue and providing the relevant transaction details.",
    category: "SUPPORT",
  },
  {
    question: "What should I do if my transaction fails?",
    answer:
      "First, check the transaction status using your transaction ID. If the issue remains unresolved, contact the support team with the transaction details.",
    category: "TRANSACTION",
  },
  {
    question: "What is the refund policy?",
    answer:
      "Refund requests are processed after transaction verification. A support ticket is created and admin approval is required before the refund workflow is completed.",
    category: "REFUND",
  },
  {
    question: "What are your customer support working hours?",
    answer:
      "Customer support working hours are not currently specified in our Knowledge Base. Please contact the support team for assistance.",
    category: "SUPPORT",
  },
];

const seedKnowledgeBase = async () => {
  try {
    await connectDB();

    for (const faq of sampleFAQs) {
      const text = `${faq.question}\n${faq.answer}`;
      const embedding = await generateEmbedding(text);

      await KnowledgeBase.findOneAndUpdate(
        { question: faq.question },
        {
          ...faq,
          embedding,
          isActive: true,
        },
        { upsert: true, new: true }
      );

      console.log("FAQ saved:", faq.question);
    }

    console.log("Knowledge Base seeding completed!");
  } catch (error) {
    console.error("Seeding failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seedKnowledgeBase();