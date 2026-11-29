import { describe, expect, it } from 'vitest';
import { cacheControlFor } from './cache-policy.js';

describe('cacheControlFor', () => {
  it.each(['assets/app-abc123.js', '/assets/app-abc123.css', 'assets/fonts/inter.woff2'])(
    'marks hashed build output %s immutable',
    (path) => {
      expect(cacheControlFor(path)).toBe('public, max-age=31536000, immutable');
    },
  );

  it.each([
    'index.html',
    '/',
    'display.html',
    'sw.js',
    '/manifest.webmanifest',
    'icons/icon-192.png',
    // only a leading assets/ segment is fingerprinted output
    'docs/assets/x.js',
    'assetsx/app.js',
  ])('revalidates %s on every use', (path) => {
    expect(cacheControlFor(path)).toBe('no-cache');
  });
});
