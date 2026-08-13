<?php
// Router for PHP's built-in server: `php -S localhost:8080 -t _site router.php`,
// run from this directory. Serves the Eleventy build (docroot _site/) as
// static files, but routes *.php requests to the actual PHP files living
// next to this router — they aren't copied into _site/ since that directory
// is wiped and regenerated on every build.

$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

if (preg_match('#^/(search|import)\.php$#', $uri, $m)) {
    require __DIR__ . "/{$m[1]}.php";
    return true;
}

return false; // let the built-in server handle it as a static file from -t _site
