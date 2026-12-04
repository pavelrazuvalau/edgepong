import type { Result } from '@edgepong/domain';
import type { AppCoreError } from './app-core-error.js';
import type { CoreDeps } from './deps.js';
import type { LogFields } from './logger.js';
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
  const fields: Record<string, Scalar> = { errorCode: error.code };
  const details: unknown = 'details' in error ? error.details : undefined;
  if (typeof details !== 'object' || details === null) return fields;
  for (const [key, value] of Object.entries(details)) {
    if (isScalar(value)) fields[key] = value;
    else if (Array.isArray(value)) fields[key] = value.map(compact).join(',');
  }
  return fields;
}

/**
 * Runs `work` and writes the one log line of the use case (spec 4a §4.3): `usecase.completed`,
 * `usecase.rejected` for an error value, or `usecase.failed` for a throw, which is then rethrown unchanged.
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
    const errorCode = thrown instanceof StorageError ? thrown.code : 'INTERNAL_ERROR';
    deps.logger.error('usecase.failed', { ...base(), errorCode });
    throw thrown;
  }
  if (result.ok) deps.logger.debug('usecase.completed', base());
  else deps.logger.warn('usecase.rejected', { ...base(), ...logFieldsOf(result.error) });
  return result;
}
