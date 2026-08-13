const fs = require("node:fs");
const path = require("node:path");

const { htmlToText, extractTitle } = require("./text");
const { chunkText } = require("./chunk");
const { hashText, loadCache, saveCache } = require("./cache");
const { createOpenAIProvider } = require("./providers/openai");

const DEFAULTS = {
  provider: undefined,
  apiKey: undefined,
  model: undefined,
  baseURL: undefined,
  batchSize: undefined,
  questionsProvider: undefined,
  questionsMode: "append",
  extensions: [".html"],
  filter: undefined,
  extractText: undefined,
  wordsPerChunk: 250,
  overlapWords: 50,
  snippetWords: 40,
  vectorPrecision: 6,
  cacheFile: ".cache/ai-search-cache.json",
  outputFile: "search-index.json",
  enabled: true,
  failOnError: false,
  log: true,
};

function resolveProvider(options) {
  if (typeof options.provider === "function") {
    return { embed: options.provider, model: options.model || "custom" };
  }
  if (options.provider && typeof options.provider.embed === "function") {
    return { embed: options.provider.embed, model: options.provider.model || options.model || "custom" };
  }

  const apiKey = options.apiKey || process.env.OPENAI_API_KEY;
  return createOpenAIProvider({
    apiKey,
    model: options.model,
    baseURL: options.baseURL,
    batchSize: options.batchSize,
  });
}

// Same duck-typing as resolveProvider: a plain function, or an object with
// an `enrich` method (e.g. createAnthropicQuestionsProvider's return value).
function resolveQuestionsProvider(options) {
  if (!options.questionsProvider) return undefined;
  if (typeof options.questionsProvider === "function") {
    return { enrich: options.questionsProvider, model: "custom-questions" };
  }
  if (typeof options.questionsProvider.enrich === "function") {
    return { enrich: options.questionsProvider.enrich, model: options.questionsProvider.model || "custom-questions" };
  }
  throw new Error(
    'eleventy-plugin-ai-search: "questionsProvider" must be a function or an object with an "enrich" method'
  );
}

// Combines a chunk's own text with its Claude-generated questions according
// to `questionsMode`. Falls back to the original text alone wherever
// enrichment produced nothing (failed request, or the model returned empty).
function applyQuestions(texts, questions, questionsMode) {
  return texts.map((text, i) => {
    const q = (questions[i] || "").trim();
    if (!q) return text;
    return questionsMode === "only" ? q : `${text}\n\n${q}`;
  });
}

// Embedding vectors carry far more decimal precision than cosine similarity
// needs; rounding before it hits JSON keeps search-index.json (and the
// cache file) a fraction of the size at no meaningful accuracy cost.
function roundVector(vector, precision) {
  const factor = 10 ** precision;
  return vector.map((v) => Math.round(v * factor) / factor);
}

function snippet(text, wordCount) {
  const words = text.split(/\s+/).filter(Boolean);
  const truncated = words.slice(0, wordCount).join(" ");
  return words.length > wordCount ? `${truncated}…` : truncated;
}

// Turns rendered Eleventy output pages into a flat list of embeddable
// chunks: `{ url, title, text, hash }`, one entry per chunk, in page order.
function buildChunks(pages, options) {
  const chunks = [];

  for (const page of pages) {
    const text = options.extractText ? options.extractText(page.content, page) : htmlToText(page.content);
    if (!text) continue;

    const title = extractTitle(page.content) || page.url;
    const pieces = chunkText(text, {
      wordsPerChunk: options.wordsPerChunk,
      overlapWords: options.overlapWords,
    });

    for (const piece of pieces) {
      chunks.push({ url: page.url, title, text: piece, hash: hashText(piece) });
    }
  }

  return chunks;
}

module.exports = function aiSearchPlugin(eleventyConfig, userOptions = {}) {
  const options = { ...DEFAULTS, ...userOptions };

  function log(...args) {
    if (options.log) console.log("[ai-search]", ...args);
  }

  eleventyConfig.on("eleventy.after", async ({ dir, results }) => {
    if (!options.enabled) {
      log("disabled, skipping");
      return;
    }

    let pages = (results || []).filter((page) =>
      options.extensions.some((ext) => page.outputPath?.endsWith(ext))
    );
    if (options.filter) {
      pages = pages.filter((page) => options.filter(page));
    }

    if (pages.length === 0) {
      log("no output pages matched, nothing to index");
      return;
    }

    const provider = resolveProvider(options);
    const questionsProvider = resolveQuestionsProvider(options);
    const chunks = buildChunks(pages, options);

    if (chunks.length === 0) {
      log("no text extracted from matched pages, nothing to index");
      return;
    }

    // Vectors produced with enrichment on aren't comparable to vectors
    // produced with it off (or with a different questions model/mode), so
    // that configuration is folded into the cache key alongside the embedding
    // model itself.
    const cacheModel = questionsProvider
      ? `${provider.model}+q:${questionsProvider.model}:${options.questionsMode}`
      : provider.model;

    const cacheFile = path.resolve(options.cacheFile);
    const cache = loadCache(cacheFile, cacheModel);

    const toEmbed = chunks.filter((c) => !cache[c.hash]);
    log(
      `${chunks.length} chunk(s) from ${pages.length} page(s), ${toEmbed.length} new/changed, ${
        chunks.length - toEmbed.length
      } cached`
    );

    const nextCache = { ...cache };

    if (toEmbed.length > 0) {
      try {
        let textsToEmbed = toEmbed.map((c) => c.text);

        if (questionsProvider) {
          try {
            const questions = await questionsProvider.enrich(textsToEmbed);
            textsToEmbed = applyQuestions(textsToEmbed, questions, options.questionsMode);
          } catch (error) {
            log("question enrichment failed, embedding original chunk text instead:", error.message || error);
          }
        }

        const vectors = await provider.embed(textsToEmbed);
        toEmbed.forEach((c, i) => {
          nextCache[c.hash] = roundVector(vectors[i], options.vectorPrecision);
        });
      } catch (error) {
        log("embedding request failed:", error.message || error);
        if (options.failOnError) throw error;
      }
    }

    const items = chunks
      .filter((c) => nextCache[c.hash])
      .map((c) => ({
        url: c.url,
        title: c.title,
        chunk: snippet(c.text, options.snippetWords),
        vector: nextCache[c.hash],
      }));

    if (items.length === 0) {
      log("no embeddings available, skipping search-index.json write");
      return;
    }

    const outputDir = dir?.output || "_site";
    const outputPath = path.join(outputDir, options.outputFile);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(
      outputPath,
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        model: provider.model,
        dimensions: items[0].vector.length,
        count: items.length,
        items,
      }),
      "utf8"
    );
    log(`wrote ${items.length} chunk(s) to ${outputPath}`);

    saveCache(cacheFile, cacheModel, nextCache);
  });
};
