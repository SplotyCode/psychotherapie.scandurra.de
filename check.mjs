// Checks the built site in dist/: links, anchors, images, titles, navigation and structured data.
import { readdir, readFile } from 'node:fs/promises';

const dist = new URL('./dist/', import.meta.url);
const site = JSON.parse(await readFile(new URL('./src/site.json', import.meta.url), 'utf8'));
const errors = [];

// A set of names, because macOS would also find files with the wrong upper or lower case.
const files = new Set((await readdir(dist, { recursive: true })).map((file) => file.normalize('NFC').replaceAll('\\', '/')));
const pages = new Map();
for (const file of [...files].filter((file) => file.endsWith('.html')).sort()) {
    pages.set(file, await readFile(new URL(encodeURIComponent(file), dist), 'utf8'));
}

function checkUrl(source, value) {
    const url = new URL(value.replaceAll('&amp;', '&'), new URL(encodeURIComponent(source), site.url));
    if (url.origin !== new URL(site.url).origin) return;
    const target = decodeURIComponent(url.pathname).slice(1) || 'index.html';
    const anchor = decodeURIComponent(url.hash).slice(1);
    if (!files.has(target)) errors.push(`${source}: "${value}" does not exist`);
    else if (anchor && !pages.get(target)?.includes(` id="${anchor}"`)) errors.push(`${source}: "${value}" has no such anchor`);
}

const titles = new Map();
for (const [file, html] of pages) {
    for (const [, name, value] of html.matchAll(/\s(href|src|srcset|content)="([^"]*)"/g)) {
        if (name === 'srcset') value.split(',').forEach((entry) => checkUrl(file, entry.trim().split(/\s+/)[0]));
        else if (name !== 'content' || value.startsWith(site.url)) checkUrl(file, value);
    }

    const title = html.match(/<title>([^<]*)<\/title>/)?.[1].trim();
    if (!title) errors.push(`${file}: no title`);
    else if (titles.has(title)) errors.push(`${file}: same title as ${titles.get(title)}`);
    titles.set(title, file);

    const inNavigation = site.navigation.some(({ url }) => (url === './' ? 'index.html' : url) === file);
    const active = html.split('aria-current="page"').length - 1;
    if (active !== Number(inNavigation)) errors.push(`${file}: ${active} active navigation items`);

    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        try {
            JSON.parse(json);
        } catch (error) {
            errors.push(`${file}: invalid structured data, ${error.message}`);
        }
    }
}

for (const [, url] of (await readFile(new URL('sitemap.xml', dist), 'utf8')).matchAll(/<loc>([^<]*)<\/loc>/g)) {
    checkUrl('sitemap.xml', url);
}

if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
}
console.log(`Checked ${pages.size} pages`);
