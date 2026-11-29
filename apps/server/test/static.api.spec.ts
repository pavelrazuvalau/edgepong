import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ErrorResponse } from '@edgepong/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY } from '../src/platform/http/security-headers.js';
import { startTestApp, type TestApp } from './helpers/test-app.js';

const webRoot = fileURLToPath(new URL('./fixtures/web', import.meta.url));
const html = (name: string) => readFileSync(`${webRoot}/${name}`, 'utf8');

describe('static serving', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });
  const get = async (url: string, method: 'GET' | 'HEAD' | 'POST' = 'GET') => {
    started ??= await startTestApp({}, { webRoot });
    return started.app.inject({ method, url });
  };

  it.each(['/', '/admin/invites', '/apix', '/admin/invites?x=1'])(
    'serves index.html for %s',
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toBe(html('index.html'));
    },
  );

  it.each(['/display/table/7', '/display/match/1', '/display/table/7?kiosk=1'])(
    'serves display.html for %s',
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(200);
      expect(res.body).toBe(html('display.html'));
    },
  );

  it.each(['/api', '/api/', '/api/unknown', '/api/unknown?x=1'])(
    'answers %s with a JSON NOT_FOUND, never HTML',
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/json');
      expect(ErrorResponse.parse(res.json()).error.code).toBe('NOT_FOUND');
    },
  );

  it.each(['/API/x', '/%61pi/x', '//api/x', '/Api', '/%2e%2e/api/x'])(
    'answers %s with a JSON NOT_FOUND (normalized /api check)',
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/json');
      expect(ErrorResponse.parse(res.json()).error.code).toBe('NOT_FOUND');
    },
  );

  it('answers an unknown path with a non-GET method with JSON NOT_FOUND', async () => {
    const res = await get('/admin/invites', 'POST');
    expect(res.statusCode).toBe(404);
    expect(ErrorResponse.parse(res.json()).error.code).toBe('NOT_FOUND');
  });

  it('answers HEAD for a client route with the HTML headers and no body', async () => {
    const res = await get('/admin/invites', 'HEAD');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toBe('');
  });

  it('serves a hashed asset as immutable', async () => {
    const res = await get('/assets/app-abc123.js');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.body).toBe(readFileSync(`${webRoot}/assets/app-abc123.js`, 'utf8'));
  });

  it.each(['/', '/admin/invites', '/display/table/7', '/sw.js', '/manifest.webmanifest'])(
    'sends no-cache for %s',
    async (url) => {
      expect((await get(url)).headers['cache-control']).toBe('no-cache');
    },
  );

  it('answers a missing asset with a plain 404, not index.html', async () => {
    const res = await get('/assets/missing.js');
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.body).not.toContain('SPA-INDEX');
  });

  it('puts the security headers on HTML and on asset responses', async () => {
    for (const url of ['/', '/display/table/7', '/assets/app-abc123.js', '/assets/missing.js']) {
      const res = await get(url);
      expect(res.headers['content-security-policy'], url).toBe(CONTENT_SECURITY_POLICY);
      expect(res.headers['x-content-type-options'], url).toBe('nosniff');
      expect(res.headers['referrer-policy'], url).toBe('no-referrer');
    }
  });

  it('keeps /healthz and a trailing-slash /api/ working beside the SPA', async () => {
    expect((await get('/healthz')).statusCode).toBe(200);
    expect((await get('/healthz/')).statusCode).toBe(200);
  });

  it('boots without static serving and warns when the web root is missing', async () => {
    started = await startTestApp({}, { webRoot: `${webRoot}/does-not-exist` });
    const line = started.logs().find((l) => l['event'] === 'static.disabled');
    expect(line).toMatchObject({ level: 'warn' });
    const res = await started.app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(404);
    expect(ErrorResponse.parse(res.json()).error.code).toBe('NOT_FOUND');
  });
});
