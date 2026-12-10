import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { CSP } from '../support/csp.js';
import { cspViolations, openStory, recordCspViolations, storyIds } from './catalog-page.js';

const SERVER_HEADERS = new URL(
  '../../apps/server/src/platform/http/security-headers.ts',
  import.meta.url,
);

test('the CSP copy equals the server source of truth', () => {
  const source = readFileSync(SERVER_HEADERS, 'utf8');
  const match = /export const CONTENT_SECURITY_POLICY\s*=\s*"([^"]+)";/.exec(source);
  expect(match?.[1], 'CONTENT_SECURITY_POLICY literal in security-headers.ts').toBe(CSP);
});

test('serves the production security headers', async ({ request }) => {
  const res = await request.get('/catalog.html');
  expect(res.status()).toBe(200);
  const headers = res.headers();
  expect(headers['content-security-policy']).toBe(CSP);
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('no-referrer');
});

test('no CSP violation on any story', async ({ page }) => {
  await recordCspViolations(page);
  const ids = await storyIds(page);
  test.setTimeout(30_000 + 2_000 * ids.length);
  expect(ids.length, 'the catalog registers at least one story').toBeGreaterThan(0);
  expect.soft(await cspViolations(page), 'CSP violations on the catalog index').toEqual([]);

  for (const id of ids) {
    await openStory(page, id);
    expect.soft(await cspViolations(page), `CSP violations on ${id}`).toEqual([]);
  }
});
