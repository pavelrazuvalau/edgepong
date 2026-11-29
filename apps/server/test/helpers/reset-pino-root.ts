import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Written against nestjs-pino 5.3.2 (pinned in apps/server/package.json).
 *
 * nestjs-pino keeps ONE root pino instance per process (first app wins), so a second app in the same
 * test file would log to the first app's (closed) stream. Its own test-only reset,
 * `__resetOutOfContextForTests`, is not exported from the package entry, hence this deep import of
 * `dist/esm/PinoLogger.js` by file URL (the same ESM module instance the app uses).
 * On a nestjs-pino upgrade, re-check the file and export still exist; this helper fails loudly if not.
 */
export async function resetPinoRoot(): Promise<void> {
  const pkg = createRequire(import.meta.url).resolve('nestjs-pino/package.json');
  const url = pathToFileURL(join(dirname(pkg), 'dist/esm/PinoLogger.js')).href;
  let mod: { __resetOutOfContextForTests?: unknown };
  try {
    mod = (await import(url)) as typeof mod;
  } catch (cause) {
    throw new Error(
      `reset-pino-root: cannot import ${url}; nestjs-pino changed its layout (written for 5.3.2)`,
      { cause },
    );
  }
  if (typeof mod.__resetOutOfContextForTests !== 'function') {
    throw new Error(
      'reset-pino-root: nestjs-pino no longer exports __resetOutOfContextForTests (written for 5.3.2)',
    );
  }
  (mod.__resetOutOfContextForTests as () => void)();
}
