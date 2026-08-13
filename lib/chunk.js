// Splits plain text into overlapping, word-bounded chunks. Overlap keeps a
// sentence that straddles a chunk boundary searchable from both chunks,
// which matters more here than in most text-splitting use cases because
// each chunk is embedded and matched independently.
const DEFAULT_WORDS_PER_CHUNK = 250;
const DEFAULT_OVERLAP_WORDS = 50;

function chunkText(text, { wordsPerChunk = DEFAULT_WORDS_PER_CHUNK, overlapWords = DEFAULT_OVERLAP_WORDS } = {}) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  if (overlapWords >= wordsPerChunk) {
    throw new Error("chunkText: overlapWords must be smaller than wordsPerChunk");
  }

  const step = wordsPerChunk - overlapWords;
  const chunks = [];

  for (let start = 0; start < words.length; start += step) {
    const slice = words.slice(start, start + wordsPerChunk);
    chunks.push(slice.join(" "));
    if (start + wordsPerChunk >= words.length) break;
  }

  return chunks;
}

module.exports = { chunkText };
