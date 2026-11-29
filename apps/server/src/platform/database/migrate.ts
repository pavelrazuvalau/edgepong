import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { migrationStatus } from './migration-status.js';

export { migrationStatus };

/** Applies pending migrations synchronously; throws (and applies nothing further) on failure. */
export function runMigrations(db: BetterSQLite3Database, migrationsFolder: string): void {
  // fail early with a clear error when the folder is not a migrations folder
  readFileSync(join(migrationsFolder, 'meta', '_journal.json'));
  migrate(db, { migrationsFolder });
}
