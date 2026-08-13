const path = require("node:path");
const aiSearchPlugin = require("eleventy-plugin-ai-search");
const { createSubprocessProvider } = require("eleventy-plugin-ai-search/lib/providers/subprocess");
const { createOpenAIProvider } = require("eleventy-plugin-ai-search/lib/providers/openai");

// Must match config.php's EMBED_BACKEND — both sides need to agree on which
// embedding model produced the index (see this demo's README, "Variant:
// OpenAI embeddings instead of self-hosted Python").
const BACKEND = process.env.EMBED_BACKEND || "subprocess";

const provider =
  BACKEND === "openai"
    ? createOpenAIProvider({ apiKey: process.env.OPENAI_API_KEY })
    : createSubprocessProvider({
        command: process.env.PYTHON || "python3",
        // In a real (non-monorepo) project, copy scripts/embed.py next to
        // this config and point args at that local copy instead.
        args: [path.join(__dirname, "..", "..", "scripts", "embed.py")],
        model: "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
      });

module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(aiSearchPlugin, {
    provider,
    // The homepage is just the search UI, not real content — skip it so it
    // doesn't show up as a search result for itself.
    filter: (page) => page.url !== "/",
  });

  return {
    dir: { input: "content", output: "_site" },
  };
};
