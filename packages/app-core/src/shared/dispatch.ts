import type { Result } from '@edgepong/domain';
import type { AppCoreError } from './app-core-error.js';
import type { CoreDeps } from './deps.js';
import type { CoreLogger, LogFields } from './logger.js';
import { StorageError } from './storage-error.js';

type Scalar = string | number | boolean | null;

const isScalar = (v: unknown): v is Scalar =>
  v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/** One list element as `a:b`: `{ kind, id }` → `kind:id`, `{ path, issue }` → `path:issue`. */
const compact = (item: unknown): string =>
  typeof item === 'object' && item !== null
    ? Object.values(item).filter(isScalar).join(':')
    : String(item);

/**
 * The log fields of an expected failure: its code plus its `details` flattened to scalars (ids, numbers,
 * codes); a list becomes `a:b,a:b`. Details carry ids and codes only, never input values.
 */
export function logFieldsOf(error: AppCoreError): LogFields {
  const fields: Record<string, Scalar> = {};
  const details: unknown = 'details' in error ? error.details : undefined;
  if (typeof details === 'object' && details !== null) {
    for (const [key, value] of Object.entries(details)) {
      if (isScalar(value)) fields[key] = value;
      else if (Array.isArray(value)) fields[key] = value.map(compact).join(',');
    }
  }
  // Last, so a details key can never overwrite it.
  return { ...fields, errorCode: error.code };
}

/** The `StorageError` details a failure line carries: ids, codes and versions, never values read or written. */
const STORAGE_DETAIL_FIELDS = [
  'kind',
  'id',
  'reason',
  'version',
  'supported',
  'fixtureId',
  'stageId',
] as const;

/** The `name` of the error's `cause` when it is an `Error` (never its message), else no field. */
const causeNameOf = (thrown: Error): LogFields =>
  thrown.cause instanceof Error ? { causeName: thrown.cause.name } : {};

/**
 * The log fields of a throw: a `StorageError` gives its code plus its `kind`, `id`, `reason`, `version`,
 * `supported`, `fixtureId` and `stageId` details (no other detail); anything else is `INTERNAL_ERROR` plus, for an `Error`, its `name` as
 * `errorName`. An `Error` with an `Error` cause adds the cause's `name` as `causeName`. Never a message, which
 * may quote user input.
 */
export function failureFieldsOf(thrown: unknown): LogFields {
  if (thrown instanceof StorageError) {
    const fields: Record<string, Scalar> = { errorCode: thrown.code };
    for (const key of STORAGE_DETAIL_FIELDS) {
      const value = thrown.details[key];
      if (value !== undefined) fields[key] = value;
    }
    return { ...fields, ...causeNameOf(thrown) };
  }
  return thrown instanceof Error
    ? { errorCode: 'INTERNAL_ERROR', errorName: thrown.name, ...causeNameOf(thrown) }
    : { errorCode: 'INTERNAL_ERROR' };
}

/** Writes one log line; a failing logger never changes the outcome of the use case (it must not throw). */
export function logSafely(
  write: (logger: CoreLogger) => void,
  deps: Pick<CoreDeps, 'logger'>,
): void {
  try {
    write(deps.logger);
  } catch {
    // Logging is best effort: a committed write or the original error must reach the caller as is.
  }
}

/**
 * Runs `work` and writes the outcome line of the use case (spec 4a §4.3): `usecase.completed`,
 * `usecase.rejected` for an error value, or `usecase.failed` for a throw (`failureFieldsOf`), which is then
 * rethrown unchanged. Business lines (`match.finished`, …) are written by `defineCommand` after its commit.
 */
export async function dispatch<O>(
  deps: CoreDeps,
  useCase: string,
  work: () => Promise<Result<O, AppCoreError>>,
): Promise<Result<O, AppCoreError>> {
  const start = deps.clock.now();
  const base = (): LogFields => ({ useCase, durationMs: deps.clock.now() - start });
  let result: Result<O, AppCoreError>;
  try {
    result = await work();
  } catch (thrown) {
    const fields = { ...base(), ...failureFieldsOf(thrown) };
    logSafely((l) => l.error('usecase.failed', fields), deps);
    throw thrown;
  }
  if (result.ok) logSafely((l) => l.debug('usecase.completed', base()), deps);
  else {
    const fields = { ...logFieldsOf(result.error), ...base() };
    logSafely((l) => l.warn('usecase.rejected', fields), deps);
  }
  return result;
}
