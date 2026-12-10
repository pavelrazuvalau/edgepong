// Guards the production build against output the server CSP would block
// (`script-src 'self'; style-src 'self'; require-trusted-types-for 'script'`) and against catalog files.
// Usage: node scripts/check-build-output.mjs [distDir]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(process.argv[2] ?? fileURLToPath(new URL('../dist', import.meta.url)));
const problems = [];

const read = (rel) => readFileSync(join(dist, rel), 'utf8');

const sw = read('sw.js');
for (const needle of ['importScripts', 'eval(', 'new Function', 'createElement']) {
  if (sw.includes(needle)) problems.push(`sw.js contains "${needle}" (Trusted Types sink)`);
}

for (const html of ['index.html', 'display.html']) {
  const text = read(html);
  if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(text))
    problems.push(`${html}: inline <script> without src`);
  if (/\sstyle=/i.test(text)) problems.push(`${html}: inline style= attribute`);
}

for (const file of readdirSync(join(dist, 'assets')).filter((f) => /^display-.*\.js$/.test(f))) {
  if (/react/i.test(read(join('assets', file)))) problems.push(`assets/${file} contains "react"`);
}
if (!readdirSync(join(dist, 'assets')).some((f) => /^display-.*\.js$/.test(f))) {
  problems.push('no assets/display-*.js chunk found');
}

// The component catalog (catalog.html, src/catalog) is a separate build (`catalog:build` → dist-catalog/),
// never shipped in the app, the image or the APK (spec §10).
if (existsSync(join(dist, 'catalog.html')))
  problems.push('catalog.html is in the production build');
for (const file of readdirSync(join(dist, 'assets')).filter((f) => /^catalog-/.test(f))) {
  problems.push(`assets/${file} is a catalog chunk in the production build`);
}

if (problems.length > 0) {
  console.error(`Build output check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Build output check passed.');
