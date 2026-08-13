// Optional build-time enrichment step: asks Claude "which questions does this
// text answer" for each chunk, so the *generated questions* can be embedded
// alongside (or instead of) the chunk's own text. Search queries are
// frequently phrased as questions themselves, so matching question-to-question
// often retrieves better than matching question-to-prose.
//
// This never runs at query time — Claude has no embeddings endpoint, so it
// only ever touches the build-time indexing pipeline (see the
// `questionsProvider` option in ai-search.js), never the search hot path.

const DEFAULT_BASE_URL = "https://api.anthropic.com/v1";
const DEFAULT_MODEL = "claude-haiku-4-5-20251001";
const DEFAULT_MAX_TOKENS = 256;
const DEFAULT_CONCURRENCY = 5;
const ANTHROPIC_VERSION = "2023-06-01";

// Asking Claude to restate "which questions does this text answer" tends to
// produce comprehension-check questions that closely echo the source text's
// own wording (e.g. text says "12 bis 24 Stunden angesetzt", question asks
// "wie lange angesetzt?"). That doesn't help retrieval much, since a plain
// embedding of the chunk already covers that vocabulary — the actual value
// of this enrichment step is bridging the gap between how content is
// *written* and how a real visitor *searches* (different words, more casual
// phrasing), so the prompt asks explicitly for that instead.
function defaultPromptTemplate(text) {
  return (
    "Welche Suchanfragen könnte jemand eingeben, der genau diesen Text finden möchte? " +
    "Formuliere die Anfragen so, wie ein Laie tatsächlich sucht: alltagssprachlich, mit " +
    "eigenen Worten und Synonymen statt der exakten Formulierungen aus dem Text — nicht " +
    "wie eine Verständnisfrage zum Text. Gib ausschließlich eine kurze Liste solcher " +
    "Suchanfragen zurück, eine pro Zeile, ohne Nummerierung, Aufzählungszeichen oder " +
    "einleitenden Satz.\n\nText:\n" +
    text
  );
}

// Runs `fn` over `items` with at most `limit` calls in flight at once,
// preserving input order in the returned array.
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function createAnthropicQuestionsProvider({
  apiKey,
  model = DEFAULT_MODEL,
  baseURL = DEFAULT_BASE_URL,
  maxTokens = DEFAULT_MAX_TOKENS,
  concurrency = DEFAULT_CONCURRENCY,
  promptTemplate = defaultPromptTemplate,
  fetchImpl = fetch,
} = {}) {
  if (!apiKey) {
    throw new Error(
      'eleventy-plugin-ai-search: the Anthropic questions provider requires an "apiKey" ' +
        "(e.g. { apiKey: process.env.ANTHROPIC_API_KEY })"
    );
  }

  async function enrichOne(text) {
    try {
      const response = await fetchImpl(`${baseURL}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          messages: [{ role: "user", content: promptTemplate(text) }],
        }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(`request failed (${response.status} ${response.statusText}): ${body}`);
      }

      const json = await response.json();
      return (json.content || [])
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
    } catch (error) {
      console.warn(
        "eleventy-plugin-ai-search: question enrichment failed for a chunk, continuing without it:",
        error.message || error
      );
      return "";
    }
  }

  async function enrich(texts) {
    return mapWithConcurrency(texts, concurrency, enrichOne);
  }

  return { enrich, model };
}

module.exports = { createAnthropicQuestionsProvider, DEFAULT_MODEL, DEFAULT_BASE_URL };
