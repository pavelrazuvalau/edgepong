import { fileURLToPath } from 'node:url';

// Resolved from this file's own location (<server>/dist/bootstrap/ when built, <server>/src/bootstrap/
// in tests) so the same defaults hold in the repo and in the Docker image (/app/apps/{server,web}).

/** Built web client: apps/web/dist. */
export function defaultWebRoot(): string {
  return fileURLToPath(new URL('../../../web/dist', import.meta.url));
}

/** Drizzle migrations: apps/server/drizzle. */
export function defaultMigrationsFolder(): string {
  return fileURLToPath(new URL('../../drizzle', import.meta.url));
}
