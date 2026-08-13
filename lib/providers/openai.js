// Default embedding provider: talks to the OpenAI embeddings endpoint (or
// any API that implements the same request/response shape, e.g. a local
// Ollama server started with `ollama serve` behind an OpenAI-compatible
// proxy). Plugin users who want Cohere, Voyage AI, a bespoke local model,
// etc. can ignore this file entirely and pass their own `embed(texts)`
// function as the `provider` option instead.

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "text-embedding-3-small";
const DEFAULT_BATCH_SIZE = 96;

function chunkArray(array, size) {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

function createOpenAIProvider({
  apiKey,
  model = DEFAULT_MODEL,
  baseURL = DEFAULT_BASE_URL,
  batchSize = DEFAULT_BATCH_SIZE,
  fetchImpl = fetch,
} = {}) {
  if (!apiKey) {
    throw new Error(
      'eleventy-plugin-ai-search: the OpenAI provider requires an "apiKey" (e.g. { apiKey: process.env.OPENAI_API_KEY })'
    );
  }

  async function embed(texts) {
    const vectors = [];

    for (const batch of chunkArray(texts, batchSize)) {
      const response = await fetchImpl(`${baseURL}/embeddings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, input: batch }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(
          `eleventy-plugin-ai-search: embedding request failed (${response.status} ${response.statusText}): ${body}`
        );
      }

      const json = await response.json();
      // The API returns items in the same order as the input array, but
      // sort by index defensively rather than assuming that holds.
      const batchVectors = json.data
        .sort((a, b) => a.index - b.index)
        .map((item) => item.embedding);
      vectors.push(...batchVectors);
    }

    return vectors;
  }

  return { embed, model };
}

module.exports = { createOpenAIProvider, DEFAULT_MODEL, DEFAULT_BASE_URL };
