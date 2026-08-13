const test = require("node:test");
const assert = require("node:assert/strict");

const { cosineSimilarity, topK } = require("../lib/similarity");

test("cosineSimilarity is 1 for identical vectors", () => {
  assert.equal(cosineSimilarity([1, 2, 3], [1, 2, 3]), 1);
});

test("cosineSimilarity is 0 for orthogonal vectors", () => {
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
});

test("cosineSimilarity is 0 when either vector is all zeros", () => {
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
});

test("topK returns the k best-scoring items, sorted best-first, with score attached", () => {
  const items = [
    { url: "/a/", vector: [1, 0] },
    { url: "/b/", vector: [0, 1] },
    { url: "/c/", vector: [0.9, 0.1] },
  ];

  const results = topK([1, 0], items, 2);
  assert.deepEqual(results.map((r) => r.url), ["/a/", "/c/"]);
  assert.equal(results[0].score, 1);
});
