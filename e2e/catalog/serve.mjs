// Static server for the built component catalog (apps/web/dist-catalog) with the production security headers,
// so the catalog sweep runs under the same CSP as the app. Usage: node catalog/serve.mjs (port: CATALOG_PORT, 4178).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// A copy of CONTENT_SECURITY_POLICY (apps/server/src/platform/http/security-headers.ts);
// catalog/csp.spec.ts fails if it drifts from the server's.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types edgepong";

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const root = fileURLToPath(new URL('../../apps/web/dist-catalog/', import.meta.url));
if (!existsSync(join(root, 'catalog.html'))) {
  console.error(
    `No catalog build at ${root}. Run \`pnpm --filter @edgepong/web catalog:build\` first.`,
  );
  process.exit(1);
}

const port = Number(process.env.CATALOG_PORT ?? 4178);

function send(res, status, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://catalog').pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (pathname === '/') pathname = '/catalog.html';
  const file = normalize(join(root, pathname));
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return send(res, 404, 'Not found');
  if (!existsSync(file) || !statSync(file).isFile()) return send(res, 404, 'Not found');
  const head = () =>
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    });
  if (req.method === 'HEAD') return head().end();
  // A read error must fail this one request visibly, not crash the server mid-suite: the headers wait for the
  // file to open, so an unreadable file is a 500 naming it; an error after that aborts the response.
  createReadStream(file)
    .once('open', function pipeOpened() {
      head();
      this.pipe(res);
    })
    .once('error', (error) => {
      console.error(`catalog/serve.mjs: cannot read ${file}: ${error.message}`);
      if (res.headersSent) res.destroy(error);
      else send(res, 500, `Cannot read ${pathname}`);
    });
}).listen(port, () => {
  console.log(`Catalog served at http://localhost:${port}/catalog.html`);
});
