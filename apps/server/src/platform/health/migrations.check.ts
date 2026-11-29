import type { CheckResult } from '@edgepong/contracts';
import type Database from 'better-sqlite3';
import { migrationStatus } from '../database/migration-status.js';
import type { ReadinessCheck } from './readiness-check.js';

export class MigrationsCheck implements ReadinessCheck {
  readonly name = 'migrations';

  constructor(
    private readonly source: { readonly sqlite: Database.Database },
    private readonly migrationsFolder: string,
  ) {}

  run(): Promise<CheckResult> {
    try {
      const { applied, expected } = migrationStatus(this.source.sqlite, this.migrationsFolder);
      return Promise.resolve(
        applied === expected
          ? { status: 'ok' }
          : { status: 'fail', detail: `applied ${applied} of ${expected} migrations` },
      );
    } catch {
      return Promise.resolve({ status: 'fail', detail: 'cannot read migration state' });
    }
  }
}
