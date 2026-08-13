<?php
// Loads the Eleventy-built _site/search-index.json into MariaDB. Run after
// every build: `npm run build && php import.php`.

require __DIR__ . '/config.php';

$indexPath = __DIR__ . '/_site/search-index.json';
if (!file_exists($indexPath)) {
    fwrite(STDERR, "search-index.json not found at $indexPath — run `npm run build` first.\n");
    exit(1);
}

$index = json_decode(file_get_contents($indexPath), true);
$pdo = ai_search_db();
$table = ai_search_table_name();

$pdo->exec("TRUNCATE TABLE $table");
$insert = $pdo->prepare(
    "INSERT INTO $table (url, title, chunk, embedding) VALUES (:url, :title, :chunk, VEC_FromText(:embedding))"
);

foreach ($index['items'] as $item) {
    $insert->execute([
        'url' => $item['url'],
        'title' => $item['title'],
        'chunk' => $item['chunk'],
        'embedding' => json_encode($item['vector']),
    ]);
}

printf(
    "Imported %d chunk(s) into MariaDB (model: %s, dimensions: %d).\n",
    count($index['items']),
    $index['model'],
    $index['dimensions']
);
