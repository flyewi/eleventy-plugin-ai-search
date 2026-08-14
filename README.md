# eleventy-plugin-ai-search

[![Buy me a coffee](https://www.buymeacoffee.com/assets/img/custom_images/orange_img.png)](https://www.buymeacoffee.com/flyewiy)

> [!CAUTION]
> **Work in progress.** APIs, defaults, and demo setups may still change without notice.
> Not yet recommended for production use.

An [Eleventy](https://www.11ty.dev/) plugin that gives a static site semantic (vector/AI)
search: instead of matching exact keywords, it finds content by *meaning*, so a search for
"Geld sparen" also surfaces articles about "Rabatte" or "Budgetierung".

The plugin only handles the **build-time** half of the system: turning your rendered pages
into text chunks, embedding them, caching the embeddings so re-builds stay cheap, and
writing a static `search-index.json`. It ships two optional, ready-to-use pieces for the
**runtime** half (turning a user's query into a vector in the browser), but you can also
bring your own.

For most Eleventy sites, a keyword search tool like
[Pagefind](https://pagefind.app/) is simpler and sufficient. Reach for this plugin when your
visitors search by *concept or question* rather than exact terminology.

## How it works

```
Markdown/Templates ──> Eleventy build ──> this plugin ──> embedding provider ──> search-index.json
                                              │
                                              └── .cache/ (only new/changed chunks re-embedded)
```

1. **Extract & chunk**: after Eleventy renders your site, the plugin reads the output HTML
   of every matched page, strips `<script>`/`<style>`/`<nav>`/`<header>`/`<footer>`, and
   splits the remaining text into ~250-word overlapping chunks.
2. **Embed**: each chunk is sent to an embedding provider (OpenAI-compatible API by default,
   or any function you provide) which returns a vector.
3. **Cache**: chunk vectors are cached on disk by content hash, keyed to the embedding
   model. Unchanged chunks are never re-sent, so re-builds are fast and cheap. Changing
   models/providers automatically invalidates the whole cache (the vectors wouldn't be
   comparable otherwise).
4. **Output**: a `search-index.json` is written into your Eleventy output directory,
   containing `{ url, title, chunk, vector }` for every chunk.

## Install

```sh
npm install eleventy-plugin-ai-search
```

## Usage

```js
// eleventy.config.js
const aiSearchPlugin = require("eleventy-plugin-ai-search");

module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(aiSearchPlugin, {
    apiKey: process.env.OPENAI_API_KEY,
  });
};
```

That's it — on every build, `_site/search-index.json` is generated (or updated) using
OpenAI's `text-embedding-3-small`.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `provider` | *(OpenAI provider)* | A function `(texts: string[]) => Promise<number[][]>`, or an object `{ embed, model }`. See [Providers](#providers). |
| `apiKey` | `process.env.OPENAI_API_KEY` | API key for the default OpenAI provider. Ignored if `provider` is set. |
| `model` | `text-embedding-3-small` | Model name for the default OpenAI provider. Also used to label a custom `provider` function in the output/cache if the provider doesn't specify its own `model`. |
| `baseURL` | `https://api.openai.com/v1` | Override to point the default provider at an OpenAI-compatible endpoint (e.g. a local proxy in front of Ollama). |
| `questionsProvider` | `undefined` | Optional `(texts: string[]) => Promise<string[]>`, or an object `{ enrich, model }`. Build-time-only "which questions does this text answer" enrichment. See [Question enrichment](#question-enrichment-build-time-optional). |
| `questionsMode` | `"append"` | `"append"` embeds the chunk text plus generated questions together; `"only"` embeds just the questions. |
| `extensions` | `[".html"]` | Only pages whose `outputPath` ends with one of these are indexed. |
| `filter` | `undefined` | Optional `(page) => boolean` for finer-grained control (e.g. skip a `noindex` page). |
| `extractText` | `undefined` | Optional `(html, page) => string` to override the built-in HTML-to-text extraction. |
| `wordsPerChunk` | `250` | Target chunk size in words. |
| `overlapWords` | `50` | Word overlap between consecutive chunks, so content near a boundary is still matchable. |
| `snippetWords` | `40` | How much of each chunk's text is stored in the index for display (truncated with `…`). The full chunk is still what gets embedded. |
| `vectorPrecision` | `6` | Decimal places each vector component is rounded to before it's written to the index/cache. Cuts `search-index.json` size substantially with no meaningful loss of similarity accuracy. |
| `cacheFile` | `.cache/ai-search-cache.json` | Where embeddings are cached between builds. Add this to `.gitignore` (or commit it — see below). |
| `outputFile` | `search-index.json` | Filename written to the Eleventy output directory. |
| `enabled` | `true` | Set to `false` to skip indexing entirely (e.g. for draft builds). |
| `failOnError` | `false` | If `true`, an embedding request failure throws and fails the build instead of just logging and keeping the previous index incomplete. |
| `log` | `true` | Set to `false` to silence console output. |

### Content extraction and `<header>`/`<footer>`

The built-in extractor (`lib/text.js`'s `htmlToText`) drops the contents of
`<script>`/`<style>`/`<noscript>`/`<svg>`/`<nav>`/`<header>`/`<footer>` by default, on the
assumption that those are site chrome (masthead, site footer) rather than article content.
**Check this assumption against your own template.** Templates that wrap a single article's
own title block — heading, breadcrumbs, subtitle — in a semantic `<header>` (common in
blog/doc themes) will have that text silently deleted from every single page's index entry,
including the page title itself. If your pages seem to embed poorly despite having relevant
prose, inspect a `search-index.json` chunk against the source HTML before assuming it's a
model-quality problem.

Fix it with a custom `extractText` that calls `htmlToText` with a narrower `skipTags` (own
your own scoping first, e.g. to just the article body, so you don't also pull in a real
sitewide nav/footer that happens to sit inside that same wrapper):

```js
const { htmlToText } = require("eleventy-plugin-ai-search/lib/text");

eleventyConfig.addPlugin(aiSearchPlugin, {
  extractText(html) {
    const match = html.match(/<div class="page">([\s\S]*?)<\/main>/i);
    return htmlToText(match ? match[1] : html, {
      skipTags: ["script", "style", "noscript", "svg", "nav", "footer"], // no "header"
    });
  },
});
```

### Caching

`.cache/ai-search-cache.json` stores one vector per chunk, keyed by a hash of the chunk's
text and the embedding model. Commit this file if you want CI builds to avoid re-embedding
unchanged content (recommended once you're paying per API call); otherwise add it to
`.gitignore` and accept that CI does a full re-embed on a clean checkout.

## Providers

The default provider calls an OpenAI-compatible embeddings endpoint
(`lib/providers/openai.js`). For anything else — Cohere, Voyage AI, a local model via
Ollama, or a fully client-side runtime story — pass your own `provider`:

```js
eleventyConfig.addPlugin(aiSearchPlugin, {
  model: "my-model-name", // used to label the cache/output; pick any stable string
  async provider(texts) {
    // texts: string[] -> return number[][] of the same length, same order
    return myEmbeddingClient.embedMany(texts);
  },
});
```

### Zero-server pairing: `lib/providers/transformers.js`

If you want the fully client-side runtime (below), build-time and runtime **must use the
same embedding model** — a query embedded with one model isn't comparable to documents
embedded with another. `lib/providers/transformers.js` embeds chunks in Node at build time
using `Xenova/multilingual-e5-small`, the same model `runtime/browser-search.mjs` loads in
the browser. Unlike a general-purpose similarity model, E5 is trained specifically for
retrieval and works across languages (including mixed-language sites) with only a modest
size increase over a plain MiniLM.

```sh
npm install @huggingface/transformers
```

```js
const { createTransformersProvider } = require("eleventy-plugin-ai-search/lib/providers/transformers");

module.exports = async function (eleventyConfig) {
  eleventyConfig.addPlugin(aiSearchPlugin, {
    provider: await createTransformersProvider(),
  });
};
```

This needs no API key and no server, at the cost of a slower build (the model runs
locally) and lower embedding quality than a hosted model like OpenAI's.

**E5 prefixes**: E5 models are trained on asymmetric query/passage pairs and expect a
literal `"passage: "` prefix on every embedded chunk and `"query: "` on the search query —
`createTransformersProvider`/`createSearch` add these by default. If you swap in a
non-E5 `model`/`modelId`, pass `passagePrefix: ""` and `queryPrefix: ""` respectively, or
retrieval quality will silently degrade.

### Self-hosted pairing: `lib/providers/subprocess.js` + `scripts/embed.py`

For a "Server" mode — your own model, called from your own backend, instead of a paid
API or a client-side download — `lib/providers/subprocess.js` embeds chunks at build
time by shelling out to an external script, and `scripts/embed.py` is a ready-to-copy
Python (`sentence-transformers`) implementation of that script's protocol. The same
script is meant to be called again at query time by your backend (see
`demo/server-php/` for a full PHP + MariaDB 11.8 example), so build-time and query-time
vectors always come from the same model — the same reasoning as the E5 pairing above,
just for a self-hosted model instead of a client-side one.

```sh
pip install sentence-transformers
```

```js
const { createSubprocessProvider } = require("eleventy-plugin-ai-search/lib/providers/subprocess");

eleventyConfig.addPlugin(aiSearchPlugin, {
  provider: createSubprocessProvider({
    args: ["scripts/embed.py"],
    model: "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
  }),
});
```

`scripts/embed.py` has two modes: a default CLI mode (reads one JSON request from
stdin, writes one JSON response to stdout, exits — simple, but reloads the model from
disk on every call) and a `--serve PORT` daemon mode (loads the model once, serves
`POST /embed` over HTTP — much faster per query, but needs a hosting plan that allows a
persistent background process, which many shared-hosting plans don't). See
`demo/server-php/README.md` for the trade-off in more detail.

## Question enrichment (build-time, optional)

Search queries are frequently phrased as casual keywords or questions ("kaffee ohne
maschine"), while indexed content is usually formal prose. `lib/providers/anthropic-questions.js`
closes that gap: at build time, for each chunk, it asks Claude to generate the kind of
casual, keyword-y search queries a visitor would actually type to find that content —
deliberately in different words than the source text, not a restatement of it — and
folds them into what actually gets embedded. Improves retrieval regardless of which
embedding provider (OpenAI, a local model, a self-hosted one) you use. Claude has no
embeddings endpoint, so this **only ever runs at build time** — it never sits in the
runtime query path.

The default prompt asks specifically for *search-style* phrasing rather than
comprehension questions about the text — "wie spare ich beim Kaffeekochen Zeit?" is more
useful embedded than "wie lange dauert die Zubereitung?", because a plain embedding of
the chunk already covers vocabulary close to the source text; the retrieval gain comes
from covering vocabulary a visitor would use that the text itself doesn't. Pass your own
`promptTemplate(text)` to `createAnthropicQuestionsProvider` to change this.

```sh
export ANTHROPIC_API_KEY=sk-ant-...
```

```js
const { createAnthropicQuestionsProvider } = require("eleventy-plugin-ai-search/lib/providers/anthropic-questions");

eleventyConfig.addPlugin(aiSearchPlugin, {
  provider: /* any embed provider */,
  questionsProvider: createAnthropicQuestionsProvider({ apiKey: process.env.ANTHROPIC_API_KEY }),
  questionsMode: "append", // or "only" to embed just the generated questions
});
```

- `questionsMode: "append"` (default) embeds the chunk's own text plus the generated
  questions together; `"only"` embeds just the questions.
- The index's stored `chunk` snippet (what's shown in results) is always the original
  page text — enrichment only changes what gets *embedded*, not what's displayed.
- Toggling `questionsProvider` on/off (or changing its model) automatically invalidates
  the cache, the same way changing the embedding model does — enriched and
  non-enriched vectors are never silently mixed.
- Any per-chunk enrichment failure falls back to embedding that chunk's original text
  alone rather than failing the build (unless `failOnError` is set).
- You can pass your own `questionsProvider` function `(texts) => Promise<string[]>`
  instead, for a different LLM.

## Runtime: querying the index in the browser

`search-index.json` only gets you halfway: something still has to turn the user's *query*
into a vector to compare against it. Two approaches are included.

### Approach A — 100% client-side (`runtime/browser-search.mjs`)

No backend, no API key. The browser downloads a small (~120MB) embedding model once via
WebAssembly and embeds queries locally.

**Requires build-time embeddings from `lib/providers/transformers.js`** (see above) — the
query and document vectors have to be in the same space.

```html
<script type="module">
  import { createSearch } from "eleventy-plugin-ai-search/lib/runtime/browser-search.mjs";
  // or copy the file into your own asset pipeline, e.g. /vendor/ai-search/

  const search = await createSearch({ indexUrl: "/search-index.json" });

  const form = document.querySelector("#search-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const results = await search.search(form.query.value, { topK: 5 });
    // results: [{ url, title, chunk, score }, ...]
    renderResults(results);
  });
</script>
```

`search(query, { topK, dedupeByUrl })`: `topK` (default `5`) caps the result count.
`dedupeByUrl` (default `true`) keeps only each page's single best-scoring chunk — a page
chunked into several ~250-word pieces routinely has multiple chunks score highly for the
same query, which otherwise fills the result list with near-duplicates of one page instead
of a spread of distinct pages. Pass `dedupeByUrl: false` if you want every matching chunk
listed (e.g. to link straight to the specific section of a long page).

The first search is slow (model download + load); subsequent searches are instant and
fully offline.

### Approach B — serverless function (recommended for production / OpenAI quality)

The query is sent to a small backend function, which embeds it with your API key and
compares it against the index server-side. Ready-to-deploy examples:

- `lib/runtime/serverless/netlify/search.js` — deploy as `netlify/functions/search.js`,
  call `/.netlify/functions/search?q=...`.
- `lib/runtime/serverless/cloudflare-worker/search.js` — deploy with `wrangler`, call
  `https://<worker>.workers.dev/?q=...`.

Both fetch `search-index.json` from your deployed site and rank it with cosine similarity
(`lib/similarity.js` has the same logic if you want to write your own for Vercel, AWS
Lambda, etc.). Set `OPENAI_API_KEY` as a secret/environment variable on the platform, not
in your repo.

```js
// example client-side call against the Netlify function
const res = await fetch(`/.netlify/functions/search?q=${encodeURIComponent(query)}`);
const { results } = await res.json();
```

## Security

**Never put an OpenAI (or other paid embedding API) key in frontend JavaScript.** If you
use a paid API, queries must be embedded server-side (Approach B) — the key would otherwise
be visible to every visitor and usable by anyone who reads your page source. Approach A
avoids this entirely by not using a paid API at query time.

## Index size

Each vector is an array of floats — 1536 numbers per chunk for OpenAI's
`text-embedding-3-small`, 384 for `multilingual-e5-small`/`all-MiniLM-L6-v2`. A large site
can produce a multi-megabyte `search-index.json`. If that becomes a problem, consider:

- Increasing `wordsPerChunk` (fewer, larger chunks).
- Narrowing `extensions`/`filter` to only the content worth searching.
- Loading vectors into an external vector database (Pinecone, Supabase Vector, Cloudflare
  Vectorize) instead of a static JSON file, and writing your own `eleventy.after` consumer
  of the same chunk-extraction/embedding pipeline (`lib/text.js`, `lib/chunk.js`) to push
  there instead.

## Demos

Two runnable, end-to-end example projects under [`demo/`](demo/):

| | [`demo/local`](demo/local/) | [`demo/server-php`](demo/server-php/) |
| --- | --- | --- |
| Embeds with | small model, in-browser | self-hosted model (Python) or OpenAI, via PHP |
| Query-time infra | none | your server + MariaDB 11.8 |
| API key needed | no | only with the `EMBED_BACKEND=openai` variant |
| Per-query cost | none | none, unless using the OpenAI variant |
| First-query latency | slow (model download) | slow–moderate (see its README) |
| Retrieval quality | good | good, best with the OpenAI variant |

`demo/server-php` covers both the self-hosted and commercial-embeddings
cases: its default (`EMBED_BACKEND=subprocess`) runs a local
`sentence-transformers` model via Python; its `EMBED_BACKEND=openai` variant
(see its README) swaps in OpenAI's embeddings API instead, called directly
from `search.php` via `curl` — no separate backend service needed either
way, everything (embedding *and* vector comparison) happens in this one PHP
endpoint on your own server.

Any mode can be combined with the optional Claude [question enrichment](#question-enrichment-build-time-optional)
step at build time — `demo/local`'s `eleventy.config.js` has a commented-out example.

## License

MIT
