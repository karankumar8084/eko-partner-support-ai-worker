const mongoose = require("mongoose");

const knowledgeBaseSchema = new mongoose.Schema(
  {
    question: {
      type: String,
      required: true,
      trim: true,
    },

    answer: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: String,
      required: true,
      trim: true,
    },

    embedding: {
      type: [Number],
      required: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

knowledgeBaseSchema.index({
  category: 1,
  isActive: 1,
});

module.exports = mongoose.model(
  "KnowledgeBase",
  knowledgeBaseSchema
);