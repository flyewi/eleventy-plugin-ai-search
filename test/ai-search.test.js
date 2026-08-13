const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const aiSearchPlugin = require("../lib/ai-search");

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// Deterministic fake embedding: turns each text into a 2-d vector so tests
// can assert on exact output without a real model.
function fakeEmbed(texts) {
  return texts.map((t) => [t.length, t.split(" ").length]);
}

function setup(options) {
  let handler;
  const eleventyConfig = {
    on(event, fn) {
      assert.equal(event, "eleventy.after");
      handler = fn;
    },
  };
  aiSearchPlugin(eleventyConfig, options);
  return (args) => handler(args);
}

function page(url, html) {
  return { url, outputPath: `_site${url}index.html`, content: html };
}

test("writes search-index.json with embeddings for matched pages", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  const run = setup({
    provider: fakeEmbed,
    model: "fake-model",
    cacheFile,
    log: false,
  });

  await run({
    dir: { output: outputDir },
    results: [page("/hello/", "<title>Hello</title><p>Hello world, this is a test page.</p>")],
  });

  const index = JSON.parse(fs.readFileSync(path.join(outputDir, "search-index.json"), "utf8"));
  assert.equal(index.model, "fake-model");
  assert.equal(index.count, 1);
  assert.equal(index.items[0].url, "/hello/");
  assert.equal(index.items[0].title, "Hello");
  // The <title> tag isn't stripped from the extracted text, so it's folded
  // into the single chunk alongside the paragraph.
  assert.deepEqual(index.items[0].vector, fakeEmbed(["Hello Hello world, this is a test page."])[0]);
});

test("only re-embeds new or changed chunks on subsequent runs", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  let calls = 0;
  const countingEmbed = (texts) => {
    calls++;
    return fakeEmbed(texts);
  };

  const run = setup({ provider: countingEmbed, model: "fake-model", cacheFile, log: false });

  const pageA = page("/a/", "<title>A</title><p>Unchanged content here.</p>");
  const pageB = page("/b/", "<title>B</title><p>First version of B.</p>");

  await run({ dir: { output: outputDir }, results: [pageA, pageB] });
  assert.equal(calls, 1);

  const pageBChanged = page("/b/", "<title>B</title><p>Second, different version of B.</p>");
  await run({ dir: { output: outputDir }, results: [pageA, pageBChanged] });

  assert.equal(calls, 2);
});

test("skips writing output when no pages match the extensions filter", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  const run = setup({ provider: fakeEmbed, cacheFile, log: false });

  await run({
    dir: { output: outputDir },
    results: [{ url: "/data.json", outputPath: "_site/data.json", content: "{}" }],
  });

  assert.equal(fs.existsSync(path.join(outputDir, "search-index.json")), false);
});

test("rounds vector components to vectorPrecision decimal places", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  const preciseEmbed = (texts) => texts.map(() => [0.123456789, -0.987654321]);
  const run = setup({ provider: preciseEmbed, model: "fake-model", cacheFile, vectorPrecision: 3, log: false });

  await run({ dir: { output: outputDir }, results: [page("/a/", "<p>Some text here.</p>")] });

  const index = JSON.parse(fs.readFileSync(path.join(outputDir, "search-index.json"), "utf8"));
  assert.deepEqual(index.items[0].vector, [0.123, -0.988]);
});

test("questionsProvider: enriched text reaches the embed provider, original text stays in the snippet", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  const embedInputs = [];
  const embed = (texts) => {
    embedInputs.push(...texts);
    return fakeEmbed(texts);
  };
  const questionsProvider = async (texts) => texts.map(() => "Was ist der Sinn dieses Textes?");

  const run = setup({
    provider: embed,
    model: "fake-model",
    questionsProvider,
    cacheFile,
    log: false,
  });

  await run({
    dir: { output: outputDir },
    results: [page("/hello/", "<title>Hello</title><p>Hello world, this is a test page.</p>")],
  });

  assert.match(embedInputs[0], /Was ist der Sinn dieses Textes\?/);
  assert.match(embedInputs[0], /Hello world, this is a test page\./);

  const index = JSON.parse(fs.readFileSync(path.join(outputDir, "search-index.json"), "utf8"));
  // The stored snippet is still the original chunk text, not the questions.
  assert.doesNotMatch(index.items[0].chunk, /Was ist der Sinn/);
});

test("questionsProvider: cache key differs from a run without enrichment, so toggling it re-embeds", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  let calls = 0;
  const countingEmbed = (texts) => {
    calls++;
    return fakeEmbed(texts);
  };
  const questionsProvider = async (texts) => texts.map(() => "Eine generierte Frage?");

  const pageA = page("/a/", "<title>A</title><p>Unchanged content here.</p>");

  const runWithout = setup({ provider: countingEmbed, model: "fake-model", cacheFile, log: false });
  await runWithout({ dir: { output: outputDir }, results: [pageA] });
  assert.equal(calls, 1);

  const runWith = setup({
    provider: countingEmbed,
    model: "fake-model",
    questionsProvider,
    cacheFile,
    log: false,
  });
  await runWith({ dir: { output: outputDir }, results: [pageA] });
  assert.equal(calls, 2); // different cache key -> re-embedded, not served from the unenriched cache
});

test("questionsProvider: falls back to the original chunk text if enrichment throws", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  const embedInputs = [];
  const embed = (texts) => {
    embedInputs.push(...texts);
    return fakeEmbed(texts);
  };
  const questionsProvider = async () => {
    throw new Error("boom");
  };

  const run = setup({ provider: embed, model: "fake-model", questionsProvider, cacheFile, log: false });

  await run({
    dir: { output: outputDir },
    results: [page("/hello/", "<title>Hello</title><p>Hello world, this is a test page.</p>")],
  });

  assert.equal(embedInputs[0], "Hello Hello world, this is a test page.");
});

test("does nothing when disabled", async () => {
  const outputDir = tmpDir("ai-search-site-");
  const cacheFile = path.join(tmpDir("ai-search-cache-"), "cache.json");

  const run = setup({ provider: fakeEmbed, cacheFile, enabled: false, log: false });

  await run({ dir: { output: outputDir }, results: [page("/a/", "<p>Some text.</p>")] });

  assert.equal(fs.existsSync(path.join(outputDir, "search-index.json")), false);
});
