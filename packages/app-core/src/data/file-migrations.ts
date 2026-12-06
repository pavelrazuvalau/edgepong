import { EXPORT_FORMAT_VERSION, ExportEnvelope, ExportFile } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { z, type ZodError } from 'zod';
import { appError, type AppCoreError } from '../shared/app-core-error.js';

/** One upgrade of an export file: version `n` in, version `n + 1` out (spec 4b §6.1). */
export type FileMigration = (file: unknown) => unknown;

/**
 * The file migrations, in order: `FILE_MIGRATIONS[i]` upgrades `formatVersion` `1 + i` to `2 + i`. Empty in 4b:
 * version 1 is the first. `formatVersion` is independent of the IndexedDB schema version.
 */
export const FILE_MIGRATIONS: readonly FileMigration[] = [];

/**
 * The `formatVersion` the code writes and reads: the contract's `EXPORT_FORMAT_VERSION` (one source), which the
 * migrations reach — `1 + FILE_MIGRATIONS.length`, checked by a test.
 */
export const CURRENT_FORMAT_VERSION = EXPORT_FORMAT_VERSION;

/** Which versions a list of migrations upgrades: `migrations[i]` takes `first + i` to `first + i + 1`. */
export interface MigrationChain {
  readonly first: number;
  readonly migrations: readonly FileMigration[];
}

const PRODUCTION: MigrationChain = { first: 1, migrations: FILE_MIGRATIONS };

/** The first issue's path (never the value): `IMPORT_INVALID` of the envelope step. */
const envelopeError = (error: ZodError): AppCoreError =>
  appError('IMPORT_INVALID', {
    step: 'envelope',
    path: (error.issues[0]?.path ?? []).map(String).join('.'),
  });

/**
 * Step 1 of the import validation (spec 4b §6.3): `file` must be an export envelope of a version the chain
 * knows (`IMPORT_INVALID { step: 'envelope', path }` otherwise); a newer version than the chain's last is
 * `IMPORT_VERSION_UNSUPPORTED`. An older one is upgraded through each migration in order. The result must be a
 * current `ExportFile` (its records are only plain objects here: step 2 checks each against its record schema).
 * `chain` is for tests (a synthetic migration); the import uses `FILE_MIGRATIONS`.
 */
export function migrateFile(
  file: unknown,
  chain: MigrationChain = PRODUCTION,
): Result<ExportFile, AppCoreError> {
  const supported = chain.first + chain.migrations.length;
  const envelope = ExportEnvelope.extend({
    formatVersion: z.number().int().min(chain.first),
  }).safeParse(file);
  if (!envelope.success) return err(envelopeError(envelope.error));
  const { formatVersion } = envelope.data;
  if (formatVersion > supported) {
    return err(appError('IMPORT_VERSION_UNSUPPORTED', { formatVersion, supported }));
  }
  const upgraded = chain.migrations
    .slice(formatVersion - chain.first)
    .reduce<unknown>((value, migrate) => migrate(value), file);
  const current = ExportFile.safeParse(upgraded);
  return current.success ? ok(current.data) : err(envelopeError(current.error));
}
