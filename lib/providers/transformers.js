// Optional build-time provider for the fully client-side runtime story: it
// embeds chunks locally in Node using the *same* model that
// runtime/browser-search.mjs loads in the browser (Xenova/multilingual-e5-small
// by default). Query and document vectors only live in the same similarity
// space when both sides use the same model, so this provider exists to keep
// that pairing correct without an API key or server.
//
// Requires the optional peer dependency "@huggingface/transformers" (the
// actively maintained v3 successor to the older "@xenova/transformers"
// package), not installed by default since most users will pick either this
// OR the OpenAI provider, not both.
const DEFAULT_MODEL = "Xenova/multilingual-e5-small";

// E5 models are trained on asymmetric query/passage pairs and expect a
// literal "passage: " prefix on every embedded document (and "query: " on
// the search query, see runtime/browser-search.mjs) — without it, retrieval
// quality drops substantially. Models outside the E5 family don't need
// this; pass `passagePrefix: ""` when using one of those instead.
const DEFAULT_PASSAGE_PREFIX = "passage: ";

async function createTransformersProvider({ model = DEFAULT_MODEL, passagePrefix = DEFAULT_PASSAGE_PREFIX } = {}) {
  let pipeline;
  try {
    ({ pipeline } = require("@huggingface/transformers"));
  } catch {
    throw new Error(
      'eleventy-plugin-ai-search: the transformers provider requires the optional dependency ' +
        '"@huggingface/transformers". Install it with `npm install @huggingface/transformers`.'
    );
  }

  const extractor = await pipeline("feature-extraction", model);

  async function embed(texts) {
    const vectors = [];
    for (const text of texts) {
      const output = await extractor(passagePrefix + text, { pooling: "mean", normalize: true });
      vectors.push(Array.from(output.data));
    }
    return vectors;
  }

  return { embed, model };
}

module.exports = { createTransformersProvider, DEFAULT_MODEL, DEFAULT_PASSAGE_PREFIX };
