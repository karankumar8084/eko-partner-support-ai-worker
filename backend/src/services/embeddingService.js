const generateEmbedding = async (text) => {
  try {
    const response = await fetch("http://localhost:11434/api/embed", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "nomic-embed-text",
        input: text,
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama API Error: ${response.status}`);
    }

    const data = await response.json();

    if (!data.embeddings || !data.embeddings[0]) {
      throw new Error("Embedding generation failed.");
    }

    return data.embeddings[0];
  } catch (error) {
    console.error("Embedding Error:", error.message);
    throw error;
  }
};

module.exports = { generateEmbedding };