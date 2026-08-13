# Demo: Local mode (100% client-side)

Both build-time and query-time embeddings use the same small model
(`Xenova/multilingual-e5-small`, via `lib/providers/transformers.js` at build
time and `lib/runtime/browser-search.mjs` in the browser). No backend, no API
key, no server — the browser downloads the model once (~120 MB) and does
everything itself from then on, fully offline.

## Setup

```sh
npm install
npm run build     # writes _site/search-index.json + copies browser-search.mjs
npm run serve     # eleventy --serve, opens on http://localhost:8080
```

Type a search query. The first search is slow (model download + load);
every search after that is instant.

## Upgrading this mode with a commercial call

This mode's embeddings stay 100% local/free, but the **build-time index**
can still be improved with a one-off Claude call per chunk (generates
"which questions does this text answer" text that gets embedded alongside
each chunk — see the root README's "Question enrichment" section). See the
commented-out `questionsProvider` line in `eleventy.config.js`. This changes
nothing about the runtime — search still never leaves the browser — only
the *quality* of what gets matched.
