const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { hashText, loadCache, saveCache } = require("../lib/cache");

function tmpCacheFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-search-cache-"));
  return path.join(dir, "cache.json");
}

test("hashText is stable for identical input and differs for different input", () => {
  assert.equal(hashText("hello"), hashText("hello"));
  assert.notEqual(hashText("hello"), hashText("world"));
});

test("loadCache returns an empty object when the cache file doesn't exist", () => {
  assert.deepEqual(loadCache(tmpCacheFile(), "model-a"), {});
});

test("saveCache then loadCache round-trips chunk vectors for the same model", () => {
  const cacheFile = tmpCacheFile();
  saveCache(cacheFile, "model-a", { abc: [1, 2, 3] });
  assert.deepEqual(loadCache(cacheFile, "model-a"), { abc: [1, 2, 3] });
});

test("loadCache discards the cache when the model changed", () => {
  const cacheFile = tmpCacheFile();
  saveCache(cacheFile, "model-a", { abc: [1, 2, 3] });
  assert.deepEqual(loadCache(cacheFile, "model-b"), {});
});
