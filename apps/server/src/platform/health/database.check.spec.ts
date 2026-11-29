import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultMigrationsFolder } from '../../bootstrap/paths.js';
import { runMigrations } from '../database/migrate.js';
import { openDatabase } from '../database/sqlite.js';
import { DatabaseCheck } from './database.check.js';
import { MigrationsCheck } from './migrations.check.js';

describe('database and migrations checks', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'edgepong-check-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('database check is ok on a writable database', async () => {
    const { sqlite, db } = openDatabase(dir);
    runMigrations(db, defaultMigrationsFolder());
    expect(await new DatabaseCheck({ sqlite }).run()).toEqual({ status: 'ok' });
    // the probe transaction is rolled back, not left open
    expect(sqlite.inTransaction).toBe(false);
    sqlite.close();
  });

  it('database check fails with a fixed detail on a read-only connection', async () => {
    const writable = openDatabase(dir);
    runMigrations(writable.db, defaultMigrationsFolder());
    writable.sqlite.close();
    const { sqlite } = openDatabase(dir, { readonly: true });
    const errors: unknown[] = [];
    const check = new DatabaseCheck({ sqlite }, (e) => errors.push(e));
    expect(await check.run()).toEqual({ status: 'fail', detail: 'database not writable' });
    // the raw SQLite error goes to the callback (the log), once per outage
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toMatch(/readonly/i);
    await check.run();
    expect(errors).toHaveLength(1);
    sqlite.close();
  });

  it('database check reports the original failure when the rollback fails too', async () => {
    const failing = {
      inTransaction: true,
      pragma: () => 0,
      exec: (sql: string) => {
        throw new Error(sql === 'ROLLBACK' ? 'rollback failed' : 'database is locked');
      },
    };
    const check = new DatabaseCheck({ sqlite: failing as unknown as Database.Database });
    const errors: Error[] = [];
    const reporting = new DatabaseCheck({ sqlite: failing as unknown as Database.Database }, (e) =>
      errors.push(e as Error),
    );
    expect(await check.run()).toEqual({ status: 'fail', detail: 'database not writable' });
    await reporting.run();
    expect(errors.map((e) => e.message)).toEqual(['database is locked']);
  });

  it('migrations check is ok when current and fails when pending', async () => {
    const { sqlite, db } = openDatabase(dir);
    const check = new MigrationsCheck({ sqlite }, defaultMigrationsFolder());
    expect(await check.run()).toEqual({ status: 'fail', detail: 'applied 0 of 1 migrations' });
    runMigrations(db, defaultMigrationsFolder());
    expect(await check.run()).toEqual({ status: 'ok' });
    sqlite.close();
  });
});
