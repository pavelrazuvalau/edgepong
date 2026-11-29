import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY } from '../src/platform/http/security-headers.js';
import { ProbeModule } from './helpers/probe.controller.js';
import { startTestApp, type TestApp } from './helpers/test-app.js';

const EXPECTED_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types edgepong";

describe('security headers', () => {
  let started: TestApp | undefined;
  afterEach(async () => {
    await started?.close();
    started = undefined;
  });

  const https = { publicOrigin: 'https://edgepong.example.com', isHttps: true };

  it('exports the exact CSP string', () => {
    expect(CONTENT_SECURITY_POLICY).toBe(EXPECTED_CSP);
  });

  it.each([
    ['a 200', '/api/__probe/ok'],
    ['a 404', '/api/nope'],
    ['a 500', '/api/__probe/boom'],
  ])('sets all headers incl. HSTS on %s for an https origin', async (_name, url) => {
    started = await startTestApp(https, { extraModules: [ProbeModule] });
    const res = await started.app.inject({ method: 'GET', url });
    expect(res.headers['content-security-policy']).toBe(EXPECTED_CSP);
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('omits HSTS (and keeps the rest) for an http origin', async () => {
    started = await startTestApp({}, { extraModules: [ProbeModule] });
    for (const url of ['/api/__probe/ok', '/api/nope']) {
      const res = await started.app.inject({ method: 'GET', url });
      expect(res.headers).not.toHaveProperty('strict-transport-security');
      expect(res.headers['content-security-policy']).toBe(EXPECTED_CSP);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
    }
  });

  it('does not derive headers from the request Host or X-Forwarded-Proto', async () => {
    started = await startTestApp(https, { extraModules: [ProbeModule] });
    const plain = await started.app.inject({ method: 'GET', url: '/api/__probe/ok' });
    const spoofed = await started.app.inject({
      method: 'GET',
      url: '/api/__probe/ok',
      headers: { host: 'evil.example', 'x-forwarded-proto': 'http' },
    });
    for (const name of [
      'content-security-policy',
      'strict-transport-security',
      'x-content-type-options',
      'referrer-policy',
    ]) {
      expect(spoofed.headers[name]).toBe(plain.headers[name]);
    }
    expect(spoofed.headers['strict-transport-security']).toBe('max-age=31536000');
  });
});
