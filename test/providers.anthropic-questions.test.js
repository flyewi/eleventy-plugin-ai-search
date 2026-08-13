const test = require("node:test");
const assert = require("node:assert/strict");

const { createAnthropicQuestionsProvider } = require("../lib/providers/anthropic-questions");

function fakeFetch(handler) {
  return async (url, init) => handler(url, init);
}

test("createAnthropicQuestionsProvider throws without an apiKey", () => {
  assert.throws(() => createAnthropicQuestionsProvider({}));
});

test("enrich sends one request per text and returns the model's text blocks joined", async () => {
  const calls = [];
  const fetchImpl = fakeFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    return {
      ok: true,
      json: async () => ({ content: [{ type: "text", text: `Q about: ${body.messages[0].content.slice(-1)}` }] }),
    };
  });

  const provider = createAnthropicQuestionsProvider({ apiKey: "test-key", fetchImpl });
  const questions = await provider.enrich(["a", "b"]);

  assert.equal(calls.length, 2);
  assert.equal(questions.length, 2);
  assert.match(questions[0], /Q about:/);
});

test("enrich returns an empty string for an item instead of throwing on a failed request", async () => {
  const fetchImpl = fakeFetch(async () => ({
    ok: false,
    status: 500,
    statusText: "Server Error",
    text: async () => "oops",
  }));

  const provider = createAnthropicQuestionsProvider({ apiKey: "test-key", fetchImpl });
  const questions = await provider.enrich(["a"]);

  assert.deepEqual(questions, [""]);
});
