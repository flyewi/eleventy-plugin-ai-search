// Cross-platform stand-in for scripts/embed.py's stdin/stdout JSON protocol,
// so test/providers.subprocess.test.js doesn't need a real Python + model
// install to verify lib/providers/subprocess.js's contract.
let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input);
  const vectors = request.texts.map((t) => [t.length]);
  process.stdout.write(JSON.stringify({ model: request.model || "echo-embed", vectors }));
});
