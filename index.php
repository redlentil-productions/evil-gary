<?php
// Serves index.html with each script and stylesheet link stamped with a hash of
// that file's contents (game.js?v=3f9a...), so every deploy gets fresh URLs that
// no browser or CDN has cached. index.html stays a plain file, so single player
// still works when it is opened directly without PHP.
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache, no-store, must-revalidate');

$html = file_get_contents(__DIR__ . '/index.html');
echo preg_replace_callback(
    '/\b(href|src)="([\w.-]+\.(?:js|css))(?:\?v=[^"]*)?"/',
    function ($m) {
        $file = __DIR__ . '/' . $m[2];
        $v = is_file($file) ? substr(md5_file($file), 0, 10) : '0';
        return $m[1] . '="' . $m[2] . '?v=' . $v . '"';
    },
    $html
);
