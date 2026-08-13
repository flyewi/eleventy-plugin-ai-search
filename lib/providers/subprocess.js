// Build-time provider for the self-hosted ("Server") mode: embeds chunks by
// shelling out to an external script (scripts/embed.py by default) instead
// of an HTTP API. Exists so that build-time embeddings and the PHP runtime's
// query-time embeddings (see demo/server-php/) go through the *same* script
// and therefore the same model/weights — same reasoning as
// lib/providers/transformers.js's browser/build pairing, just for a
// self-hosted model instead of a client-side one.
//
// Protocol: one JSON object `{ texts, model }` written to the child's stdin,
// one JSON object `{ model, vectors }` read from its stdout, then the child
// exits. scripts/embed.py implements this in its default (non `--serve`)
// mode.
const { spawn } = require("node:child_process");

const DEFAULT_COMMAND = "python3";
const DEFAULT_ARGS = ["scripts/embed.py"];

function createSubprocessProvider({ command = DEFAULT_COMMAND, args = DEFAULT_ARGS, model, cwd } = {}) {
  async function embed(texts) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { cwd });

      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));

      child.on("error", reject);
      child.on("close", (code) => {
        if (code !== 0) {
          reject(
            new Error(
              `eleventy-plugin-ai-search: "${command} ${args.join(" ")}" exited with code ${code}: ${stderr.trim()}`
            )
          );
          return;
        }
        try {
          const response = JSON.parse(stdout);
          resolve(response.vectors);
        } catch (error) {
          reject(
            new Error(
              `eleventy-plugin-ai-search: could not parse JSON from "${command} ${args.join(" ")}": ${
                error.message
              }`
            )
          );
        }
      });

      child.stdin.write(JSON.stringify({ texts, model }));
      child.stdin.end();
    });
  }

  return { embed, model: model || "subprocess" };
}

module.exports = { createSubprocessProvider, DEFAULT_COMMAND, DEFAULT_ARGS };
