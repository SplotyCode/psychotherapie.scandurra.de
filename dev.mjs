// Serves dist/ on this computer, rebuilds on changes and reloads open pages.
import { spawnSync } from 'node:child_process';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const root = new URL('./', import.meta.url);
const dist = new URL('dist/', root);
const port = Number(process.env.PORT ?? 8000);
const types = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.xml': 'application/xml',
    '.txt': 'text/plain', '.jpg': 'image/jpeg', '.png': 'image/png', '.avif': 'image/avif',
};
const reload = '<script>new EventSource("/_reload").onmessage = () => location.reload()</script>';
const browsers = new Set();

function build() {
    const { status } = spawnSync(process.execPath, ['build.mjs'], { cwd: root, stdio: 'inherit' });
    if (status === 0) browsers.forEach((browser) => browser.write('data: reload\n\n'));
}

let timer;
function rebuild() {
    clearTimeout(timer);
    timer = setTimeout(build, 100);
}

build();
watch(new URL('src/', root), { recursive: true }, rebuild);
watch(new URL('build.mjs', root), rebuild);

createServer(async (request, response) => {
    // URL removes any ../ from the path, so only files in dist/ are served.
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/_reload') {
        response.writeHead(200, { 'Content-Type': 'text/event-stream' }).flushHeaders();
        browsers.add(response);
        request.on('close', () => browsers.delete(response));
        return;
    }
    const path = pathname === '/' ? 'index.html' : pathname.slice(1);
    const send = (status, type, body) => response
        .writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
        .end(type === types['.html'] ? body + reload : body);
    try {
        send(200, types[extname(path)] ?? 'application/octet-stream', await readFile(new URL(`./${path}`, dist)));
    } catch {
        send(404, types['.html'], await readFile(new URL('404.html', dist)).catch(() => 'Not found'));
    }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
