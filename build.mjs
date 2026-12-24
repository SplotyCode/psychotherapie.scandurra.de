// Builds src/ into dist/ and minifies HTML and CSS.
//
// Template syntax (layouts, components and pages):
//   {{name}}, {{group.name}}             value from site.json or the page's front matter
//   {{> name}}                           src/components/name.html
//   {{#if name}}...{{else}}...{{/if}}    conditional, else is optional, no nesting
//   {{#each name}}...{{/each}}           loop over a list
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { minify } from 'html-minifier-terser';
import { transform } from 'lightningcss';

const src = new URL('./src/', import.meta.url);
const dist = new URL('./dist/', import.meta.url);

const read = (path) => readFile(new URL(path, src), 'utf8');

async function readTemplates(directory) {
    const files = (await readdir(new URL(directory, src))).filter((file) => file.endsWith('.html'));
    return Object.fromEntries(await Promise.all(files.map(async (file) =>
        [file.slice(0, -'.html'.length), await read(directory + file)])));
}

function lookup(values, name, kind) {
    if (!Object.hasOwn(values, name)) throw new Error(`Unknown ${kind} "${name}"`);
    return values[name];
}

function render(template, data, components) {
    return template
        .replace(/\{\{#each (\w+)}}([\s\S]*?)\{\{\/each}}/g, (_, name, body) =>
            lookup(data, name, 'list').map((item) => render(body, { ...data, ...item }, components)).join(''))
        .replace(/\{\{#if (\w+)}}([\s\S]*?)(?:\{\{else}}([\s\S]*?))?\{\{\/if}}/g,
            (_, name, yes, no = '') => data[name] ? yes : no)
        // One pass, so that inserted values are never interpreted as templates. Anything unknown fails the build.
        .replace(/\{\{(> )?([^{}]+)}}/g, (_, partial, name) => partial
            ? render(lookup(components, name, 'component'), data, components)
            : name.split('.').reduce((values, key) => lookup(values, key, 'value'), data));
}

function parsePage(source, file) {
    const match = source.match(/^---\n([\s\S]*?)---\n([\s\S]*)$/);
    if (!match) return { meta: {}, content: source };
    const meta = {};
    for (const line of match[1].split('\n').filter((line) => line.trim())) {
        const separator = line.indexOf(':');
        if (separator < 0) throw new Error(`${file}: invalid front matter line "${line}"`);
        const value = line.slice(separator + 1).trim();
        meta[line.slice(0, separator).trim()] = value === 'true' ? true : value === 'false' ? false : value;
    }
    return { meta, content: match[2] };
}

const htmlOptions = {
    collapseWhitespace: true,
    // Keep one space: navigation items and columns are inline, so the gaps between them are visible.
    conservativeCollapse: true,
    removeComments: true,
    minifyJS: true,
};

// Oldest browsers the CSS output has to work in.
const cssTargets = { chrome: 80 << 16, firefox: 78 << 16, safari: 13 << 16, ios_saf: 13 << 16 };

const site = JSON.parse(await read('site.json'));
const layouts = await readTemplates('layouts/');
const components = await readTemplates('components/');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(new URL('assets/', src), dist, { recursive: true });

for (const file of (await readdir(dist, { recursive: true })).filter((file) => file.endsWith('.css'))) {
    const url = new URL(file, dist);
    const { code } = transform({
        filename: file, code: await readFile(url), minify: true, targets: cssTargets,
    });
    await writeFile(url, code);
}

const sitemap = [];
const pages = (await readdir(new URL('pages/', src))).filter((file) => file.endsWith('.html'));
for (const file of pages) {
    const { meta, content } = parsePage(await read(`pages/${encodeURIComponent(file)}`), file);
    const url = file.normalize('NFC');
    // The home page is only ever linked as the directory itself.
    const path = url === 'index.html' ? '' : encodeURIComponent(url);
    const canonical = site.url + path;
    if (!meta.notFound) sitemap.push(canonical);
    const layout = meta.layout ?? 'base';
    const data = {
        ...site,
        ...meta,
        canonical,
        navigation: site.navigation.map((item) => ({ ...item, active: item.url === (path ? url : './') })),
    };
    data.content = render(content, data, components);
    const html = render(lookup(layouts, layout, 'layout'), data, components);
    await writeFile(new URL(encodeURIComponent(url), dist), await minify(html, htmlOptions));
}

await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map((url) => `<url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`);
await writeFile(new URL('robots.txt', dist), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}sitemap.xml\n`);

console.log(`Built ${pages.length} pages into dist/`);
