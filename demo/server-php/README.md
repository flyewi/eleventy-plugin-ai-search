# Demo: Server mode (self-hosted model + PHP + MariaDB 11.8)

Build-time embeddings come from a locally-run `sentence-transformers` model
(`scripts/embed.py`, shared with the query side — see the root README's
"Self-hosted server mode" section for why that pairing matters). At query
time, a plain PHP endpoint (`search.php`) embeds the search box's text with
the same script and asks MariaDB's native `VECTOR` column for the nearest
chunks. No API key, no third-party service — everything runs on your own
server.

## Requirements

- Python 3 with `sentence-transformers` installed (`pip install sentence-transformers`)
- PHP 8+ with the `pdo_mysql` and `curl` extensions
- MariaDB **11.7+** (native `VECTOR` support; this demo targets 11.8)
- Node.js (build step only)

## Setup

```sh
# 1. Start MariaDB (or point config.php at an existing 11.7+ server instead)
docker compose up -d

# 2. Install & build
npm install
npm run build          # writes _site/search-index.json using scripts/embed.py

# 3. Load the vectors into MariaDB
php import.php

# 4. Serve — note the -t _site and router.php: PHP's built-in server needs
#    a router so one process serves both the Eleventy build output (_site/,
#    regenerated on every build) and search.php/import.php (which live next
#    to this README, not inside _site/). Serving with a plain `php -S
#    localhost:8080` and no router only serves this directory, where "/"
#    404s because the built homepage lives in _site/ instead.
php -S localhost:8080 -t _site router.php
```

Open `http://localhost:8080/` and search. `search.php` calls Python fresh for
every request by default (see below) — expect the first search after each
page load to take a couple of seconds while the model loads from disk.

## Two ways to call the embedding model from PHP

`config.php` supports both; pick based on what your hosting allows:

1. **Per-request script call** (default) — `proc_open()` runs
   `scripts/embed.py` once per search, which loads the model from disk each
   time (a few seconds of latency). Works wherever PHP is allowed to spawn
   processes at all, including many shared-hosting plans — **but not all**:
   some hosts (Strato's shared "Webhosting" packages among them) disable
   `proc_open()`/`shell_exec()` entirely. If that's your setup, either move
   to a plan that allows it (a Strato VPS/managed server with SSH access
   does), or use the OpenAI variant below instead.

2. **Persistent daemon** — run `python3 embed.py --serve 8091` once as a
   long-running background process (via `systemd`, `supervisor`, a `screen`/
   `tmux` session, etc.), then set `AI_SEARCH_EMBED_DAEMON_URL=http://127.0.0.1:8091/embed`
   before starting PHP. Much lower per-query latency (model stays loaded),
   but needs a hosting plan that allows a background process to keep
   running — a VPS or root server, not typical shared hosting.

## Variant: OpenAI embeddings instead of self-hosted Python

If your hosting blocks `proc_open()`/`shell_exec()` (or you'd simply rather
not manage a Python install), set `EMBED_BACKEND=openai` — `search.php`
then calls OpenAI's embeddings API directly via `curl` instead of spawning
Python, and `eleventy.config.js` switches its build-time provider to match.
Everything (embedding *and* vector comparison) still happens in this one PHP
endpoint, on your own server — no separate backend/Functions host needed.
The trade-off: an OpenAI API key and its per-query cost.

`curl` (outbound HTTPS) is virtually always allowed, even on hosting that
blocks `proc_open()` — that's the whole point of this variant on
restrictive shared hosting like Strato's Webhosting packages.

```sh
export EMBED_BACKEND=openai
export OPENAI_API_KEY=sk-...

# OpenAI's text-embedding-3-small has a different vector size (1536) than
# the self-hosted model (384), so it gets its own table — load this once:
docker exec -i <your-mariadb-container> mariadb -uai_search -p ai_search_demo < db/schema-openai.sql

npm run build       # eleventy.config.js reads EMBED_BACKEND too
php import.php      # writes into chunks_openai, not chunks
php -S localhost:8080 -t _site router.php
```

`EMBED_BACKEND` must be set consistently across all three steps (build,
import, serve) — mixing `subprocess`-built vectors with `openai`-configured
`search.php` (or vice versa) compares vectors from different, incompatible
models and produces meaningless scores. Note this variant's `search.php`
still doesn't need `EMBED_DAEMON_URL`/`AI_SEARCH_EMBED_DAEMON_URL` at all —
those only apply to the `subprocess` backend.

## Schema notes

`db/schema.sql` declares `embedding VECTOR(384)` — 384 is the output
dimension of `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`
(the model `eleventy.config.js` and `config.php` both point at). If you swap
in a different model, update the column dimension to match, and re-run
`import.php` (build-time and query-time vectors must always come from the
same model — see the root README).

The `VECTOR INDEX (embedding) M=8 DISTANCE=cosine` clause must declare
`DISTANCE=cosine` explicitly to match `search.php`'s `VEC_DISTANCE_COSINE`
query — an index built for the (default) Euclidean distance is silently
ignored by a cosine query, falling back to a full table scan.
