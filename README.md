# www.scandurra.de

The practice website is generated from HTML and JSON. Edit `src/`. Each build replaces `dist/`, which is ignored by Git.

## Build and preview

From the repository root with Node.js 22 or later and npm, run

```sh
npm ci
npm run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000/). Python is optional for preview. You can also open `dist/index.html` directly. After edits, run `npm run build` again in another terminal and refresh. Stop the server with Ctrl+C.

## Edit the site

| Change | Source |
| --- | --- |
| Shared browser title and ordered navigation | [src/site.json](src/site.json) |
| Page content, including the Impressum | [src/pages/](src/pages/) |
| Document structure and metadata | [src/layouts/base.html](src/layouts/base.html) |
| Header, inline menu icon, navigation, sidebar and footer | [src/components/](src/components/) |
| Styles, images and custom domain | [src/assets/](src/assets/) |

For a new page, create `src/pages/example.html` with an article. Add its exact filename and label to the navigation array if it belongs in the menu. Preserve existing filenames, capitalization and umlauts when editing pages. The build normalizes output filenames to NFC and marks the matching navigation item active.

Page metadata is optional. Start at the first line with LF line endings. Each line is a key and value split at the first colon. Only `true` and `false` become booleans. Quotes remain part of the text.

```html
---
hidePracticeCard: true
---
<article>
    <h2>Beispiel</h2>
    <p>Hier steht der Inhalt.</p>
</article>
```

Set `quote` and `quoteAuthor` together for a sidebar quotation. Omit `hidePracticeCard` to show the practice details. The default layout is `base`. Page metadata overrides site values, so leave `title` in the shared configuration.

### Template syntax

[build.mjs](build.mjs) processes layouts and components. Page HTML is inserted verbatim. Values are unescaped, so use trusted content and escape special characters where needed.

| Syntax | Meaning |
| --- | --- |
| `{{title}}` | Insert a value |
| `{{content}}` | Insert the page body |
| `{{> header}}` | Render a component by filename without its extension |
| `{{#if quote}}…{{else}}…{{/if}}` | Choose content based on a value. The else branch is optional. |
| `{{#each navigation}}…{{/each}}` | Render once per item using its fields, including `url`, `label` and `active` |

Use flat field names. Avoid nested conditionals, nested loops and circular component references.

## Check and deploy

Before merging, check navigation and footer links, the shared page title, the portrait and the Impressum. At 550 px or narrower, open and close the menu with touch and keyboard. Resize to desktop and check the links remain visible. Check reduced motion as well.

The [Pages workflow](.github/workflows/deploy.yml) builds pull requests. A push to `main` or a manual run on `main` deploys the built `dist/` artifact to GitHub Pages. Check both jobs in Actions and verify [www.scandurra.de](https://www.scandurra.de/) after deployment.

## Portrait benchmark

The source [Praxis.jpg](src/assets/image/Praxis.jpg) at commit `1753dee` is a 328 × 439 px JPEG weighing 26,332 bytes. The table compares additional compression of this JPEG at the original dimensions. The current build copies the JPEG unchanged.

| Format | Encoder quality | Bytes | Saved vs JPEG | RGB PSNR (dB) |
| --- | ---: | ---: | ---: | ---: |
| JPEG reference | — | 26,332 | — | — |
| WebP | 75 | 6,906 | 73.8% | 37.58 |
| WebP | 84 | 11,198 | 57.5% | 40.17 |
| WebP | 90 | 16,774 | 36.3% | 42.66 |
| AVIF | 60 | 9,146 | 65.3% | 40.13 |
| AVIF | 62 | 9,628 | 63.4% | 40.44 |
| AVIF | 70 | 13,167 | 50.0% | 43.27 |

**Recommendation:** AVIF at quality 60 saves 17,186 bytes. At approximately 40 dB it is 18.3% smaller than WebP at quality 84. If finer hair and skin detail matters more, compare AVIF at 70. Keep the JPEG as a fallback in a `<picture>` element if adopting AVIF.

Quality numbers are codec-specific. Higher PSNR means closer pixel agreement with the decoded JPEG. It cannot measure detail already lost in that JPEG or guarantee equal perceived quality. Compare decoded images at actual size before choosing. These are file sizes, not page load times.

### Repeat the benchmark

The following optional tools are separate from the website build. Measurements used ImageMagick 7.1.2-38, libwebp 1.6.0 and libavif 1.4.1 with libaom 3.15.3 and dav1d 1.5.3. Other versions may give different results.

Run from the repository root in a POSIX shell. Both encoders use the same decoded RGB reference. The script prints bytes and PSNR for each candidate and keeps previews in a temporary directory.

```sh
(
    set -eu
    dir=$(mktemp -d)
    echo "Previews in $dir"
    magick src/assets/image/Praxis.jpg -strip "PNG24:$dir/reference.png"
    cd "$dir"
    measure() {
        # ImageMagick returns 1 for different images and 2 for an error.
        result=$(magick compare -metric PSNR reference.png "$1.png" null: 2>&1) ||
            [ "$?" -eq 1 ] || { echo "$result" >&2; exit 1; }
        printf '%s  %s bytes  %s dB\n' "$1" "$(wc -c < "$1")" "${result%% *}"
    }
    for q in 75 84 90; do
        cwebp -quiet -m 6 -q "$q" reference.png -o "$q.webp"
        dwebp -quiet "$q.webp" -o "$q.webp.png"
        measure "$q.webp"
    done
    for q in 60 62 70; do
        avifenc -c aom -q "$q" -s 6 -y 420 --range full --cicp 1/13/6 \
            reference.png "$q.avif" >/dev/null
        avifdec "$q.avif" "$q.avif.png" >/dev/null
        measure "$q.avif"
    done
)
```
