import type { CheckResult } from '@edgepong/contracts';
import type Database from 'better-sqlite3';
import type { ReadinessCheck } from './readiness-check.js';

/** The database accepts writes: take the write lock and give it back. */
export class DatabaseCheck implements ReadinessCheck {
  readonly name = 'database';

  /** True while the last probe failed, so the cause is reported once per outage, not per probe. */
  private failing = false;

  /** `onFailure` receives the raw error (paths, SQLite internals): it belongs in the log, not the response. */
  constructor(
    private readonly source: { readonly sqlite: Database.Database },
    private readonly onFailure: (error: unknown) => void = () => undefined,
  ) {}

  run(): Promise<CheckResult> {
    const { sqlite } = this.source;
    try {
      sqlite.exec('BEGIN IMMEDIATE');
      // BEGIN IMMEDIATE alone succeeds on a read-only connection; a header write does not
      sqlite.exec(
        `PRAGMA user_version = ${sqlite.pragma('user_version', { simple: true }) as number}`,
      );
      sqlite.exec('ROLLBACK');
      this.failing = false;
      return Promise.resolve({ status: 'ok' });
    } catch (error) {
      try {
        if (sqlite.inTransaction) sqlite.exec('ROLLBACK');
      } catch {
        // a failing rollback must not escape the check; the original failure is what we report
      }
      if (!this.failing) this.onFailure(error);
      this.failing = true;
      return Promise.resolve({ status: 'fail', detail: 'database not writable' });
    }
  }
}
