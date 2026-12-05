import type { ExportFile } from '@edgepong/contracts';
import { ok, type Result } from '@edgepong/domain';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { ValidatedSnapshot } from './exported-kinds.js';
import { migrateFile } from './file-migrations.js';
import { validateSnapshot } from './validate-snapshot.js';

/** A file that passed every validation step, with its parsed records. */
export interface CheckedFile {
  readonly file: ExportFile;
  readonly snapshot: ValidatedSnapshot;
}

/** The whole import validation (spec 4b §6.3): migrate the file to the current version, then steps 2–5. */
export function checkFile(raw: unknown): Result<CheckedFile, AppCoreError> {
  const file = migrateFile(raw);
  if (!file.ok) return file;
  const snapshot = validateSnapshot(file.value);
  return snapshot.ok ? ok({ file: file.value, snapshot: snapshot.value }) : snapshot;
}
