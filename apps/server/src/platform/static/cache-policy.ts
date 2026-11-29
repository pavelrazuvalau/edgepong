/**
 * Cache-Control for a file of the built web client, by its path relative to the web root.
 * Only `assets/` holds fingerprinted build output (content hash in the file name); every other
 * file (HTML entries, the service worker, the manifest, icons) keeps its name across releases
 * and is revalidated on every use.
 */
export function cacheControlFor(path: string): string {
  return path.replace(/^\/+/, '').startsWith('assets/')
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';
}
