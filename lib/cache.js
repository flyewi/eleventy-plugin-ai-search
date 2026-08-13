const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function hashText(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

// Loads the on-disk embedding cache, keyed by chunk-text hash. The cache
// also records which embedding model produced it: vectors from different
// models aren't comparable, so switching models (or providers) must start
// from an empty cache rather than silently mixing incompatible vectors.
function loadCache(cacheFile, model) {
  try {
    const raw = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
    if (raw.model !== model) return {};
    return raw.chunks || {};
  } catch {
    return {};
  }
}

function saveCache(cacheFile, model, chunks) {
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify({ model, chunks }, null, 2), "utf8");
}

module.exports = { hashText, loadCache, saveCache };
