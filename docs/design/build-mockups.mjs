// Builds the kept Phase 5 mock-ups: wraps each brainstorming-companion fragment in the companion frame's CSS,
// replaces Google Fonts <link>s with local @font-face rules and stubs the companion helpers.
// One-shot tool, kept for provenance; the generated files in ./mockups are the snapshot.
// Usage: node docs/design/build-mockups.mjs <fragments-dir> <frame-template.html>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [fragmentsDir, templatePath] = process.argv.slice(2);
if (!fragmentsDir || !templatePath) {
  console.error('usage: node build-mockups.mjs <fragments-dir> <frame-template.html>');
  process.exit(1);
}
const outDir = join(dirname(fileURLToPath(import.meta.url)), 'mockups');
const SKIP = new Set(['13-waiting.html']);

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const CYRILLIC = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const FAMILIES = [
  { family: 'Saira', slug: 'saira', weights: [400, 600, 700], subsets: ['latin'] },
  { family: 'Saira Condensed', slug: 'saira-condensed', weights: [500, 700, 800], subsets: ['latin'] },
  { family: 'Fira Sans', slug: 'fira-sans', weights: [400, 600, 700], subsets: ['latin', 'cyrillic'] },
  {
    family: 'Fira Sans Condensed',
    slug: 'fira-sans-condensed',
    weights: [600, 700, 800],
    subsets: ['latin', 'cyrillic'],
  },
];

const fontFaces = FAMILIES.flatMap(({ family, slug, weights, subsets }) =>
  weights.flatMap((weight) =>
    subsets.map(
      (subset) =>
        `@font-face { font-family: '${family}'; font-style: normal; font-display: swap; font-weight: ${weight}; ` +
        `src: url('fonts/${slug}-${subset}-${weight}-normal.woff2') format('woff2'); ` +
        `unicode-range: ${subset === 'latin' ? LATIN : CYRILLIC}; }`,
    ),
  ),
).join('\n');

const template = readFileSync(templatePath, 'utf8');
const frameCss = /<style>([\s\S]*?)<\/style>/.exec(template)?.[1];
if (frameCss === undefined) throw new Error('no <style> in the frame template');

const stubs = `<script>function toggleSelect(el) { /* no-op: the companion's selection helper */ }</script>`;

for (const file of readdirSync(fragmentsDir).filter((f) => /^\d\d-.*\.html$/.test(f) && !SKIP.has(f))) {
  const fragment = readFileSync(join(fragmentsDir, file), 'utf8')
    .replace(/<link[^>]*(fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>\s*/g, '');
  const title = file.replace(/\.html$/, '');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>EdgePong mock-up ${title}</title>
<style>
${fontFaces}
</style>
<style>${frameCss}</style>
</head>
<body>
${stubs}
<div class="main"><div id="frame-content">
${fragment}
</div></div>
</body>
</html>
`;
  writeFileSync(join(outDir, file), html);
  console.log('wrote', file);
}
