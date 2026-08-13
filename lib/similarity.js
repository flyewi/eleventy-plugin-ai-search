// Shared by the build-time plugin's tests and by the runtime search
// snippets (browser + serverless) documented in the README. Kept dependency
// free so the runtime files can be copy-pasted into a Worker/Function
// without pulling in this package at request time.

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Returns the `k` items with the highest cosine similarity to `queryVector`,
// each annotated with its `score`, sorted best-first.
function topK(queryVector, items, k = 5, { vectorKey = "vector" } = {}) {
  return items
    .map((item) => ({ ...item, score: cosineSimilarity(queryVector, item[vectorKey]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

module.exports = { cosineSimilarity, topK };
