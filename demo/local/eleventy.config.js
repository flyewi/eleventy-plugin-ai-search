const aiSearchPlugin = require("eleventy-plugin-ai-search");
const { createTransformersProvider } = require("eleventy-plugin-ai-search/lib/providers/transformers");
// A fully local/self-hosted embed provider can still be *improved* with a
// one-off commercial call at build time: uncomment this and the
// `questionsProvider` line below to have Claude generate "which questions
// does this text answer" per chunk before embedding, without adding any
// commercial dependency to the runtime query path (see demo/commercial/ and
// the root README for details).
// const { createAnthropicQuestionsProvider } = require("eleventy-plugin-ai-search/lib/providers/anthropic-questions");

module.exports = async function (eleventyConfig) {
  eleventyConfig.addPlugin(aiSearchPlugin, {
    provider: await createTransformersProvider(),
    // The homepage is just the search UI, not real content — skip it so it
    // doesn't show up as a search result for itself.
    filter: (page) => page.url !== "/",
    // questionsProvider: createAnthropicQuestionsProvider({ apiKey: process.env.ANTHROPIC_API_KEY }),
  });

  // browser-search.mjs must load the *same* model as createTransformersProvider
  // above (both default to Xenova/multilingual-e5-small) — see the root
  // README's "Zero-server pairing" section.
  eleventyConfig.addPassthroughCopy({
    "node_modules/eleventy-plugin-ai-search/lib/runtime/browser-search.mjs": "vendor/ai-search/browser-search.mjs",
  });

  return {
    dir: { input: "content", output: "_site" },
  };
};
