<?php
// Query endpoint for the Server demo: embeds `q` with the same self-hosted
// model used at build time (see config.php / scripts/embed.py), then asks
// MariaDB 11.8's native VECTOR index for the nearest chunks.
//
// Call as /search.php?q=...

require __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');

$query = trim($_GET['q'] ?? '');
if ($query === '') {
    http_response_code(400);
    echo json_encode(['error' => 'missing "q" query parameter']);
    exit;
}

try {
    $vector = ai_search_embed_query($query);
} catch (Throwable $e) {
    http_response_code(502);
    echo json_encode(['error' => 'embedding failed: ' . $e->getMessage()]);
    exit;
}

try {
    $pdo = ai_search_db();
    $table = ai_search_table_name();
    $stmt = $pdo->prepare(
        "SELECT url, title, chunk, VEC_DISTANCE_COSINE(embedding, VEC_FromText(:v)) AS distance
         FROM $table
         ORDER BY distance ASC
         LIMIT 5"
    );
    $stmt->execute(['v' => json_encode($vector)]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
} catch (Throwable $e) {
    http_response_code(502);
    echo json_encode(['error' => 'database query failed: ' . $e->getMessage()]);
    exit;
}

// VEC_DISTANCE_COSINE is a distance (0 = identical), so report a
// similarity-style score for consistency with the browser/serverless demos.
$results = array_map(function ($row) {
    return [
        'url' => $row['url'],
        'title' => $row['title'],
        'chunk' => $row['chunk'],
        'score' => 1 - (float) $row['distance'],
    ];
}, $rows);

echo json_encode(['results' => $results]);
