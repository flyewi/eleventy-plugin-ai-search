const test = require("node:test");
const assert = require("node:assert/strict");

const { chunkText } = require("../lib/chunk");

test("chunkText returns a single chunk when text fits within wordsPerChunk", () => {
  const text = Array.from({ length: 100 }, (_, i) => `word${i}`).join(" ");
  const chunks = chunkText(text, { wordsPerChunk: 250, overlapWords: 50 });
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].split(" ").length, 100);
});

test("chunkText splits long text into overlapping chunks", () => {
  const words = Array.from({ length: 600 }, (_, i) => `w${i}`);
  const text = words.join(" ");
  const chunks = chunkText(text, { wordsPerChunk: 250, overlapWords: 50 });

  // step = 200, starts at 0, 200, 400 -> 3 chunks
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].split(" ")[0], "w0");
  // second chunk starts 200 words in, overlapping the tail of the first
  assert.equal(chunks[1].split(" ")[0], "w200");
  assert.equal(chunks[2].split(" ")[0], "w400");
});

test("chunkText returns an empty array for empty input", () => {
  assert.deepEqual(chunkText(""), []);
  assert.deepEqual(chunkText("   "), []);
});

test("chunkText rejects overlapWords >= wordsPerChunk", () => {
  assert.throws(() => chunkText("a b c", { wordsPerChunk: 10, overlapWords: 10 }));
});
