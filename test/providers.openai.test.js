const test = require("node:test");
const assert = require("node:assert/strict");

const { createOpenAIProvider } = require("../lib/providers/openai");

function fakeFetch(handler) {
  return async (url, init) => handler(url, init);
}

test("createOpenAIProvider throws without an apiKey", () => {
  assert.throws(() => createOpenAIProvider({}));
});

test("embed sends batched requests and returns vectors in input order", async () => {
  const calls = [];
  const fetchImpl = fakeFetch(async (url, init) => {
    calls.push(JSON.parse(init.body).input);
    const body = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({
        data: body.input.map((text, i) => ({ index: i, embedding: [text.length] })),
      }),
    };
  });

  const provider = createOpenAIProvider({ apiKey: "test-key", batchSize: 2, fetchImpl });
  const vectors = await provider.embed(["a", "bb", "ccc"]);

  assert.deepEqual(vectors, [[1], [2], [3]]);
  assert.equal(calls.length, 2); // batchSize 2 -> [a, bb], [ccc]
});

test("embed throws with response details on a non-ok response", async () => {
  const fetchImpl = fakeFetch(async () => ({
    ok: false,
    status: 401,
    statusText: "Unauthorized",
    text: async () => "invalid api key",
  }));

  const provider = createOpenAIProvider({ apiKey: "bad-key", fetchImpl });
  await assert.rejects(() => provider.embed(["hi"]), /401/);
});
