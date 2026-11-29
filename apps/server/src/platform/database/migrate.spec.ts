import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultMigrationsFolder } from '../../bootstrap/paths.js';
import { migrationStatus, runMigrations } from './migrate.js';
import { openDatabase } from './sqlite.js';

describe('migrations', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'edgepong-migrate-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports nothing applied before the first run', () => {
    const { sqlite } = openDatabase(dir);
    expect(migrationStatus(sqlite, defaultMigrationsFolder())).toEqual({ applied: 0, expected: 1 });
    sqlite.close();
  });

  it('applies the baseline on a fresh data dir, in WAL mode with the required pragmas', () => {
    const { sqlite, db } = openDatabase(dir);
    runMigrations(db, defaultMigrationsFolder());
    expect(migrationStatus(sqlite, defaultMigrationsFolder())).toEqual({ applied: 1, expected: 1 });
    expect(existsSync(join(dir, 'edgepong.db'))).toBe(true);
    expect(sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(sqlite.pragma('busy_timeout', { simple: true })).toBe(5000);
    sqlite.close();
  });

  it('is a no-op when run twice', () => {
    const { sqlite, db } = openDatabase(dir);
    runMigrations(db, defaultMigrationsFolder());
    runMigrations(db, defaultMigrationsFolder());
    expect(migrationStatus(sqlite, defaultMigrationsFolder())).toEqual({ applied: 1, expected: 1 });
    sqlite.close();
  });

  it('fails loudly when the migrations folder is missing', () => {
    const { sqlite, db } = openDatabase(dir);
    expect(() => runMigrations(db, join(dir, 'nope'))).toThrow();
    sqlite.close();
  });
});
