// Builds src/ into dist/. No dependencies.
//
// Template syntax (layouts and components only, page content is copied verbatim):
//   {{name}}                             value from site.json or the page's front matter
//   {{> name}}                           src/components/name.html
//   {{#if name}}...{{else}}...{{/if}}    conditional, else is optional, no nesting
//   {{#each name}}...{{/each}}           loop over a list
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';

const src = new URL('./src/', import.meta.url);
const dist = new URL('./dist/', import.meta.url);

const read = (path) => readFile(new URL(path, src), 'utf8');

async function readTemplates(directory) {
    const files = (await readdir(new URL(directory, src))).filter((file) => file.endsWith('.html'));
    return Object.fromEntries(await Promise.all(files.map(async (file) =>
        [file.slice(0, -'.html'.length), (await read(directory + file)).replace(/\n$/, '')])));
}

function lookup(values, name, kind) {
    if (!Object.hasOwn(values, name)) throw new Error(`Unknown ${kind} "${name}"`);
    return values[name];
}

function render(template, data, components) {
    return template
        .replace(/\{\{#each (\w+)\}\}\n?([\s\S]*?)\{\{\/each\}\}\n?/g, (_, name, body) =>
            lookup(data, name, 'list').map((item) => render(body, { ...data, ...item }, components)).join(''))
        .replace(/\{\{#if (\w+)\}\}(\n?)([\s\S]*?)(?:\{\{else\}\}\n?([\s\S]*?))?\{\{\/if\}\}(\n?)/g,
            (_, name, blockStart, yes, no = '', end) => (data[name] ? yes : no) + (blockStart ? '' : end))
        // One pass, so that inserted values are never interpreted as templates.
        .replace(/\{\{(> )?(\w+)\}\}/g, (_, partial, name) => partial
            ? render(lookup(components, name, 'component'), data, components)
            : lookup(data, name, 'value'));
}

function parsePage(source, file) {
    const match = source.match(/^---\n([\s\S]*?)---\n([\s\S]*)$/);
    if (!match) throw new Error(`${file}: missing front matter`);
    const meta = {};
    for (const line of match[1].split('\n').filter((line) => line.trim())) {
        const separator = line.indexOf(':');
        if (separator < 0) throw new Error(`${file}: invalid front matter line "${line}"`);
        const value = line.slice(separator + 1).trim();
        meta[line.slice(0, separator).trim()] = value === 'true' ? true : value === 'false' ? false : value;
    }
    return { meta, content: match[2] };
}

const site = JSON.parse(await read('site.json'));
const layouts = await readTemplates('layouts/');
const components = await readTemplates('components/');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(new URL('assets/', src), dist, { recursive: true });

const pages = (await readdir(new URL('pages/', src))).filter((file) => file.endsWith('.html'));
for (const file of pages) {
    const { meta, content } = parsePage(await read(`pages/${encodeURIComponent(file)}`), file);
    const url = file.normalize('NFC');
    const layout = meta.layout ?? 'base';
    const html = layout === 'none' ? content : render(lookup(layouts, layout, 'layout'), {
        ...site,
        ...meta,
        navigation: site.navigation.map((item) => ({ ...item, active: item.url === url })),
        content: content.replace(/\n$/, ''),
    }, components);
    await writeFile(new URL(encodeURIComponent(url), dist), html);
}

console.log(`Built ${pages.length} pages into dist/`);
