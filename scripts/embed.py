#!/usr/bin/env python3
"""Embedding backend for the self-hosted ("Server") mode of eleventy-plugin-ai-search.

Not published to npm — this is a reference implementation you copy onto your
own server (or adapt). It exists so that build-time embeddings (called from
Node via lib/providers/subprocess.js) and query-time embeddings (called from
PHP, see demo/server-php/) come from the *exact same* model, the same way
lib/providers/transformers.js and runtime/browser-search.mjs are paired for
the fully client-side mode.

Requires: pip install sentence-transformers

Two modes:

1. CLI (default) — reads one JSON object from stdin, writes one JSON object
   to stdout, exits. Simplest to call (`proc_open`/`subprocess.run`), but
   reloads the model from disk on every invocation (a few seconds). Fine for
   a demo or low-traffic site; this is what works on hosting that doesn't
   allow long-running background processes (many shared-hosting plans).

     $ echo '{"texts": ["hello world"]}' | python3 embed.py
     {"model": "...", "vectors": [[...]]}

2. Daemon (`--serve PORT`) — loads the model once, then serves POST /embed
   with the same JSON request/response shape over HTTP on 127.0.0.1:PORT.
   Much faster per query, but needs a process that keeps running between
   requests (a VPS/root server with systemd/supervisor, not typical shared
   hosting). Start it once, point the PHP side at http://127.0.0.1:PORT/embed
   instead of shelling out.

     $ python3 embed.py --serve 8091 &
"""

import json
import sys

DEFAULT_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

_model_cache = {}


def get_model(name):
    if name not in _model_cache:
        # Imported lazily so `--help`/argument errors don't pay the (slow)
        # import cost of sentence-transformers/torch.
        from sentence_transformers import SentenceTransformer

        _model_cache[name] = SentenceTransformer(name)
    return _model_cache[name]


def embed(texts, model_name):
    model = get_model(model_name or DEFAULT_MODEL)
    vectors = model.encode(texts, normalize_embeddings=True)
    return {"model": model_name or DEFAULT_MODEL, "vectors": [v.tolist() for v in vectors]}


def run_cli():
    request = json.loads(sys.stdin.read())
    response = embed(request["texts"], request.get("model"))
    sys.stdout.write(json.dumps(response))
    sys.stdout.write("\n")


def run_server(port):
    from http.server import BaseHTTPRequestHandler, HTTPServer

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            if self.path != "/embed":
                self.send_response(404)
                self.end_headers()
                return

            length = int(self.headers.get("Content-Length", 0))
            request = json.loads(self.rfile.read(length))
            try:
                response = embed(request["texts"], request.get("model"))
                body = json.dumps(response).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as error:  # noqa: BLE001 - report to the caller, keep serving
                body = json.dumps({"error": str(error)}).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        def log_message(self, format, *args):  # noqa: A002 - silence default access logging
            pass

    # Pre-load the default model once at startup so the first request isn't
    # slow, and so a broken install fails fast instead of on first query.
    get_model(DEFAULT_MODEL)

    server = HTTPServer(("127.0.0.1", port), Handler)
    print(f"embed.py: serving on http://127.0.0.1:{port}/embed", file=sys.stderr)
    server.serve_forever()


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--serve":
        run_server(int(sys.argv[2]))
    else:
        run_cli()
