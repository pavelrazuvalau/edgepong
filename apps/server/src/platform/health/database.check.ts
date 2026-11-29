import type { CheckResult } from '@edgepong/contracts';
import type Database from 'better-sqlite3';
import type { ReadinessCheck } from './readiness-check.js';

/** The database accepts writes: take the write lock and give it back. */
export class DatabaseCheck implements ReadinessCheck {
  readonly name = 'database';

  constructor(private readonly source: { readonly sqlite: Database.Database }) {}

  run(): Promise<CheckResult> {
    const { sqlite } = this.source;
    try {
      sqlite.exec('BEGIN IMMEDIATE');
      // BEGIN IMMEDIATE alone succeeds on a read-only connection; a header write does not
      sqlite.exec(
        `PRAGMA user_version = ${sqlite.pragma('user_version', { simple: true }) as number}`,
      );
      sqlite.exec('ROLLBACK');
      return Promise.resolve({ status: 'ok' });
    } catch (error) {
      try {
        if (sqlite.inTransaction) sqlite.exec('ROLLBACK');
      } catch {
        // a failing rollback must not escape the check; the original failure is what we report
      }
      return Promise.resolve({
        status: 'fail',
        detail: error instanceof Error ? error.message : 'database not writable',
      });
    }
  }
}
