import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * nestjs-pino keeps ONE root pino instance per process (first app wins), so a second app in the same
 * test file would log to the first app's (closed) stream. Its own test-only reset is not exported from
 * the package entry, so it is loaded by file URL — the same ESM module instance the app uses.
 */
export async function resetPinoRoot(): Promise<void> {
  const pkg = createRequire(import.meta.url).resolve('nestjs-pino/package.json');
  const url = pathToFileURL(join(dirname(pkg), 'dist/esm/PinoLogger.js')).href;
  const mod = (await import(url)) as { __resetOutOfContextForTests: () => void };
  mod.__resetOutOfContextForTests();
}
