<?php
// Shared config for import.php and search.php.

// Which embedding backend to use, end to end (query time here, and
// eleventy.config.js must be set up to match at build time — see this
// demo's README, "Variant: OpenAI embeddings instead of self-hosted Python"):
//   - "subprocess" (default) — self-hosted sentence-transformers via
//     scripts/embed.py, called through proc_open()/a daemon. No API key,
//     no third-party service, but needs proc_open() (or a persistent
//     background process for the daemon option) allowed on this host.
//   - "openai" — OpenAI's embeddings API, called directly from PHP via
//     curl. Needs an OPENAI_API_KEY and a paid API, but only needs plain
//     outbound HTTPS (curl), which is allowed on far more hosting plans
//     (including typical Strato shared-hosting) than proc_open() is.
define('EMBED_BACKEND', getenv('EMBED_BACKEND') ?: 'subprocess');

define('EMBED_MODEL', 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2');
// Adjust this path if you copied scripts/embed.py to sit next to this demo
// instead of running it from inside the plugin's own repo checkout.
define('EMBED_SCRIPT', __DIR__ . '/../../scripts/embed.py');

// If set (e.g. via `python3 embed.py --serve 8091` running as a background
// service), queries are embedded over HTTP instead of spawning a fresh
// Python process per request — much lower latency, but needs a hosting plan
// that allows long-running background processes (a VPS/root server; many
// shared-hosting plans, including typical Strato "Webhosting" packages,
// don't). Leave unset to fall back to the per-request script call, which
// works wherever PHP is allowed to spawn processes at all.
define('EMBED_DAEMON_URL', getenv('AI_SEARCH_EMBED_DAEMON_URL') ?: null);

define('OPENAI_MODEL', 'text-embedding-3-small');

// The two backends produce differently-sized, incompatible vectors (384
// dimensions vs. 1536), so each gets its own table — see db/schema.sql vs.
// db/schema-openai.sql. Switching EMBED_BACKEND therefore also switches
// which table import.php/search.php read and write.
function ai_search_table_name(): string
{
    return EMBED_BACKEND === 'openai' ? 'chunks_openai' : 'chunks';
}

function ai_search_db(): PDO
{
    static $pdo;
    if ($pdo) {
        return $pdo;
    }

    $host = getenv('DB_HOST') ?: '127.0.0.1';
    $port = getenv('DB_PORT') ?: '3306';
    $name = getenv('DB_NAME') ?: 'ai_search_demo';
    $user = getenv('DB_USER') ?: 'ai_search';
    $pass = getenv('DB_PASSWORD') ?: 'ai_search';

    $pdo = new PDO("mysql:host=$host;port=$port;dbname=$name;charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
    return $pdo;
}

// Embeds a single query string, returning a plain float array. Routes to
// whichever backend EMBED_BACKEND selects.
function ai_search_embed_query(string $query): array
{
    if (EMBED_BACKEND === 'openai') {
        return ai_search_embed_via_openai($query);
    }

    return EMBED_DAEMON_URL
        ? ai_search_embed_via_daemon($query)
        : ai_search_embed_via_subprocess($query);
}

// Option C: OpenAI's embeddings API directly from PHP. No Python, no
// proc_open() — just outbound HTTPS, which is why this is the variant to
// reach for on hosting that blocks process spawning.
function ai_search_embed_via_openai(string $query): array
{
    $apiKey = getenv('OPENAI_API_KEY');
    if (!$apiKey) {
        throw new RuntimeException('OPENAI_API_KEY is not set (required when EMBED_BACKEND=openai)');
    }

    $ch = curl_init('https://api.openai.com/v1/embeddings');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            "Authorization: Bearer $apiKey",
        ],
        CURLOPT_POSTFIELDS => json_encode(['model' => OPENAI_MODEL, 'input' => $query]),
        CURLOPT_TIMEOUT => 15,
    ]);
    $body = curl_exec($ch);
    if ($body === false) {
        throw new RuntimeException('OpenAI embedding request failed: ' . curl_error($ch));
    }

    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $response = json_decode($body, true);
    if ($status !== 200 || !isset($response['data'][0]['embedding'])) {
        throw new RuntimeException("OpenAI embedding request returned HTTP $status: $body");
    }

    return $response['data'][0]['embedding'];
}

// Option A: spawn `python3 scripts/embed.py` fresh for this one query.
// Simple, works wherever proc_open() isn't disabled, but reloads the model
// from disk every time (typically a few seconds).
function ai_search_embed_via_subprocess(string $query): array
{
    $python = getenv('PYTHON') ?: 'python3';
    $descriptorSpec = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];

    $process = proc_open([$python, EMBED_SCRIPT], $descriptorSpec, $pipes);
    if (!is_resource($process)) {
        throw new RuntimeException('could not start embedding script (is proc_open() disabled on this host?)');
    }

    fwrite($pipes[0], json_encode(['texts' => [$query], 'model' => EMBED_MODEL]));
    fclose($pipes[0]);

    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);

    $exitCode = proc_close($process);
    if ($exitCode !== 0) {
        throw new RuntimeException("embedding script exited with code $exitCode: $stderr");
    }

    $response = json_decode($stdout, true);
    if (!isset($response['vectors'][0])) {
        throw new RuntimeException("embedding script returned no vector: $stdout");
    }
    return $response['vectors'][0];
}

// Option B: call a persistent `python3 embed.py --serve PORT` daemon over
// HTTP. Much faster per query (the model is already loaded), but requires a
// hosting plan that allows a background process to keep running.
function ai_search_embed_via_daemon(string $query): array
{
    $ch = curl_init(EMBED_DAEMON_URL);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode(['texts' => [$query], 'model' => EMBED_MODEL]),
        CURLOPT_TIMEOUT => 10,
    ]);
    $body = curl_exec($ch);
    if ($body === false) {
        // No curl_close() — deprecated as of PHP 8.5 and unnecessary since
        // PHP 8: the CurlHandle is freed automatically once $ch goes out of
        // scope.
        throw new RuntimeException("embedding daemon request failed: " . curl_error($ch));
    }

    $response = json_decode($body, true);
    if (!isset($response['vectors'][0])) {
        throw new RuntimeException("embedding daemon returned no vector: $body");
    }
    return $response['vectors'][0];
}
