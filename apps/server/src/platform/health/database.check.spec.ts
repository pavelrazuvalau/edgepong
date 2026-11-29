import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

  it('database check fails with a detail on a read-only connection', async () => {
    const writable = openDatabase(dir);
    runMigrations(writable.db, defaultMigrationsFolder());
    writable.sqlite.close();
    const { sqlite } = openDatabase(dir, { readonly: true });
    const result = await new DatabaseCheck({ sqlite }).run();
    expect(result.status).toBe('fail');
    expect(result.detail).toEqual(expect.any(String));
    sqlite.close();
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
