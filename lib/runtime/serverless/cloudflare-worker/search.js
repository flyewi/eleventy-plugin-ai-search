// Cloudflare Worker that embeds the incoming query with the OpenAI API and
// ranks it against the site's search-index.json by cosine similarity. Set
// the OPENAI_API_KEY secret with `wrangler secret put OPENAI_API_KEY`, and
// SITE_URL as a plain var pointing at your deployed origin.
//
// Call it from the browser as `https://<your-worker>.workers.dev/?q=...`.

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function embedQuery(query, env) {
  const model = env.AI_SEARCH_MODEL || "text-embedding-3-small";
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({ model, input: query }),
  });
  if (!response.ok) {
    throw new Error(`embedding request failed: ${response.status} ${response.statusText}`);
  }
  const json = await response.json();
  return json.data[0].embedding;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const query = url.searchParams.get("q");
    if (!query) {
      return Response.json({ error: 'missing "q" query parameter' }, { status: 400 });
    }

    const [queryVector, index] = await Promise.all([
      embedQuery(query, env),
      fetch(`${env.SITE_URL}/search-index.json`).then((res) => res.json()),
    ]);

    const results = index.items
      .map((item) => ({ ...item, score: cosineSimilarity(queryVector, item.vector) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ url: itemUrl, title, chunk, score }) => ({ url: itemUrl, title, chunk, score }));

    return Response.json({ results });
  },
};
