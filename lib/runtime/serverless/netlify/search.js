// Netlify Function that embeds the incoming query with the OpenAI API and
// ranks it against the site's search-index.json by cosine similarity. This
// is where the OpenAI API key lives — it must never be shipped to the
// browser (see README "Security" section).
//
// Deploy as netlify/functions/search.js, then call it from the browser as
// `/.netlify/functions/search?q=...`.
//
// The search-index.json produced at build time (via lib/providers/openai.js
// with the same "model") is fetched from the deployed site itself, so no
// extra copy step is needed — set SITE_URL to your deployed origin.

const OPENAI_MODEL = process.env.AI_SEARCH_MODEL || "text-embedding-3-small";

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

async function embedQuery(query) {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({ model: OPENAI_MODEL, input: query }),
  });
  if (!response.ok) {
    throw new Error(`embedding request failed: ${response.status} ${response.statusText}`);
  }
  const json = await response.json();
  return json.data[0].embedding;
}

exports.handler = async (event) => {
  const query = event.queryStringParameters?.q;
  if (!query) {
    return { statusCode: 400, body: JSON.stringify({ error: 'missing "q" query parameter' }) };
  }

  const siteUrl = process.env.SITE_URL || `https://${event.headers.host}`;
  const [queryVector, index] = await Promise.all([
    embedQuery(query),
    fetch(`${siteUrl}/search-index.json`).then((res) => res.json()),
  ]);

  const results = index.items
    .map((item) => ({ ...item, score: cosineSimilarity(queryVector, item.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ url, title, chunk, score }) => ({ url, title, chunk, score }));

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ results }),
  };
};
