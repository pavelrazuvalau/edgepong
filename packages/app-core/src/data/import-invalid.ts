import {
  appError,
  type AppCoreErrorDetails,
  type AppCoreErrorOf,
  type ImportDerivedReason,
} from '../shared/app-core-error.js';

type Details = AppCoreErrorDetails['IMPORT_INVALID'];

/**
 * `IMPORT_INVALID` for the import validation (spec 4b §6.3): the step, the kind and id of the record and the path
 * into the file (`records.<kind>.<index>[.<field>]`) — ids and paths, never values (07 §4). A missing id is left
 * out rather than set to undefined.
 */
export function importInvalid(
  step: Details['step'],
  kind: string,
  id: string | undefined,
  path: string,
): AppCoreErrorOf<'IMPORT_INVALID'> {
  return appError(
    'IMPORT_INVALID',
    id === undefined ? { step, kind, path } : { step, kind, id, path },
  );
}

/** `IMPORT_INVALID` of step `derived` (spec 4b §6.3 step 5): the record, the path and why it was refused. */
export function derivedInvalid(
  reason: ImportDerivedReason,
  kind: string,
  id: string,
  path: string,
): AppCoreErrorOf<'IMPORT_INVALID'> {
  return appError('IMPORT_INVALID', { step: 'derived', kind, id, path, reason });
}
