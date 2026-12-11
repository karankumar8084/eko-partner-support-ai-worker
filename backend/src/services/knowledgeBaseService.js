const KnowledgeBase = require("../models/KnowledgeBase");
const { generateEmbedding } = require("./embeddingService");

// RAG Configuration
const MIN_SIMILARITY_SCORE = Number(
  process.env.KB_MIN_SIMILARITY_SCORE || 0.65
);

// Add new knowledge to Knowledge Base
const addKnowledge = async (question, answer, category) => {
  const text = `${question}\n${answer}`;

  const embedding = await generateEmbedding(text);

  return KnowledgeBase.create({
    question,
    answer,
    category,
    embedding,
  });
};

// Calculate cosine similarity
const cosineSimilarity = (a, b) => {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    a.length === 0 ||
    a.length !== b.length
  ) {
    return 0;
  }

  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    magnitudeA += a[i] * a[i];
    magnitudeB += b[i] * b[i];
  }

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0;
  }

  return (
    dotProduct /
    (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB))
  );
};

// Search relevant knowledge
const searchKnowledge = async (query, limit = 3) => {
  if (typeof query !== "string" || !query.trim()) {
    return [];
  }

  const queryEmbedding = await generateEmbedding(query.trim());

  const documents = await KnowledgeBase.find({
    isActive: true,
  }).lean();

  if (!documents.length) {
    return [];
  }

  const results = documents
    .map((doc) => ({
      question: doc.question,
      answer: doc.answer,
      category: doc.category,
      score: cosineSimilarity(
        queryEmbedding,
        doc.embedding
      ),
    }))
    .filter(
      (item) => item.score >= MIN_SIMILARITY_SCORE
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Number(limit) || 3));

  return results;
};

module.exports = {
  addKnowledge,
  searchKnowledge,
};