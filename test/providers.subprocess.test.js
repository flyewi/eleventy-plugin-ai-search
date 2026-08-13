const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { createSubprocessProvider } = require("../lib/providers/subprocess");

// Uses this same Node process as the "external script" interpreter, so these
// tests don't depend on python3/sentence-transformers being installed —
// only the stdin/stdout JSON protocol (shared with scripts/embed.py) is
// under test here.
function fixture(name) {
  return path.join(__dirname, "fixtures", name);
}

test("embed writes texts to stdin and returns the vectors parsed from stdout", async () => {
  const provider = createSubprocessProvider({
    command: process.execPath,
    args: [fixture("echo-embed.js")],
    model: "test-model",
  });

  const vectors = await provider.embed(["a", "bb", "ccc"]);
  assert.deepEqual(vectors, [[1], [2], [3]]);
});

test("embed rejects with stderr content when the script exits non-zero", async () => {
  const provider = createSubprocessProvider({
    command: process.execPath,
    args: [fixture("failing-embed.js")],
  });

  await assert.rejects(() => provider.embed(["a"]), /simulated failure/);
});

test("model defaults to a sensible label when not provided", () => {
  const provider = createSubprocessProvider({ command: process.execPath, args: [fixture("echo-embed.js")] });
  assert.equal(provider.model, "subprocess");
});
