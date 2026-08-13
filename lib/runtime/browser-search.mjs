// Zero-server runtime search client. Loads a small embedding model
// (Xenova/multilingual-e5-small, ~120MB, matching lib/providers/transformers.js)
// via WebAssembly directly in the browser, so a search query never has to
// leave the visitor's machine and no API key or backend is required.
//
// Usage (no bundler needed — this is a plain ES module):
//
//   <script type="module">
//     import { createSearch } from "/vendor/ai-search/browser-search.mjs";
//     const search = await createSearch({ indexUrl: "/search-index.json" });
//     const results = await search.search("wie erstelle ich ein template", { topK: 5 });
//   </script>
//
// IMPORTANT: the search-index.json this reads from must have been built
// with lib/providers/transformers.js using the *same* modelId, otherwise
// query vectors and document vectors live in different spaces and
// similarity scores are meaningless.

const DEFAULT_MODEL_ID = "Xenova/multilingual-e5-small";
const DEFAULT_CDN_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.0";

// E5 models expect a literal "query: " prefix on the search query (and
// "passage: " on indexed documents, see lib/providers/transformers.js) —
// pass `queryPrefix: ""` if modelId isn't from the E5 family.
const DEFAULT_QUERY_PREFIX = "query: ";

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

export async function createSearch({
  indexUrl = "/search-index.json",
  modelId = DEFAULT_MODEL_ID,
  cdnUrl = DEFAULT_CDN_URL,
  queryPrefix = DEFAULT_QUERY_PREFIX,
} = {}) {
  const [{ pipeline }, index] = await Promise.all([
    import(/* webpackIgnore: true */ cdnUrl),
    // indexUrl has no content hash in its filename, so it changes in place
    // on every deploy; "no-cache" forces a revalidation request instead of
    // trusting a stale copy the browser's heuristic cache thinks is fresh.
    fetch(indexUrl, { cache: "no-cache" }).then((res) => {
      if (!res.ok) throw new Error(`ai-search: failed to fetch ${indexUrl} (${res.status})`);
      return res.json();
    }),
  ]);

  const extractor = await pipeline("feature-extraction", modelId);

  async function embedQuery(query) {
    const output = await extractor(queryPrefix + query, { pooling: "mean", normalize: true });
    return Array.from(output.data);
  }

  async function search(query, { topK = 5, dedupeByUrl = true } = {}) {
    const queryVector = await embedQuery(query);
    let scored = index.items
      .map((item) => ({ ...item, score: cosineSimilarity(queryVector, item.vector) }))
      .sort((a, b) => b.score - a.score);

    if (dedupeByUrl) {
      // Adjacent chunks of the same page routinely all score highly for a
      // matching query, which would otherwise fill the result list with
      // near-duplicates of the same page instead of distinct pages — keep
      // only each page's single best-scoring chunk.
      const seen = new Set();
      scored = scored.filter((item) => {
        if (seen.has(item.url)) return false;
        seen.add(item.url);
        return true;
      });
    }

    return scored.slice(0, topK);
  }

  return { search, embedQuery, index };
}
