import { join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';

export const DB_FILE_NAME = 'edgepong.db';

export interface OpenDatabaseOptions {
  /** Read-only connection (diagnostics and tests); the WAL pragma is not written. */
  readonly?: boolean;
}

export function openDatabase(
  dataDir: string,
  options: OpenDatabaseOptions = {},
): { sqlite: Database.Database; db: BetterSQLite3Database } {
  const readonly = options.readonly === true;
  const sqlite = new Database(join(dataDir, DB_FILE_NAME), { readonly });
  if (!readonly) sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  return { sqlite, db: drizzle(sqlite) };
}
