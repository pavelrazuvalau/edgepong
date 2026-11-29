import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';

export interface MigrationStatus {
  applied: number;
  expected: number;
}

/** `expected` = migrations in the journal shipped with this build; `applied` = rows in drizzle's table. */
export function migrationStatus(
  sqlite: Database.Database,
  migrationsFolder: string,
): MigrationStatus {
  const journal = JSON.parse(
    readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8'),
  ) as {
    entries: unknown[];
  };
  const table = sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
    .get();
  const applied = table
    ? (sqlite.prepare('SELECT count(*) AS n FROM "__drizzle_migrations"').get() as { n: number }).n
    : 0;
  return { applied, expected: journal.entries.length };
}
