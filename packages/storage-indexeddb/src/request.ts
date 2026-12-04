import { StorageError, type StorageFailureReason } from '@edgepong/app-core';

/** Whether `e` is an error (a `DOMException` from IndexedDB) named `name`. */
export const isNamed = (e: unknown, name: string): boolean =>
  typeof e === 'object' && e !== null && (e as { readonly name?: unknown }).name === name;

/**
 * The `DOMException` names that mean the backend cannot be used right now (no room, the transaction or the
 * connection ended, an unknown backend failure): `STORAGE_UNAVAILABLE`.
 */
const UNAVAILABLE = new Set([
  'UnknownError',
  'QuotaExceededError',
  'AbortError',
  'InvalidStateError',
  'TransactionInactiveError',
  'ReadOnlyError',
  'VersionError',
]);

/**
 * `cause` as the store reports it. A `StorageError` stays as it is. An infrastructure `DOMException` (see
 * `UNAVAILABLE`) is `STORAGE_UNAVAILABLE` with `reason`; a `NotFoundError` — a store or index the code expects
 * is missing from the database — is `STORAGE_CORRUPTED { reason: 'schema-mismatch' }`. Anything else (a
 * `DataError` for a key IndexedDB refuses, a `TypeError`, a non-`DOMException`) is a bug in the caller and is
 * returned unchanged, so it reaches the logs as `INTERNAL_ERROR` instead of passing for an outage.
 */
export function toStorageError(cause: unknown, reason: StorageFailureReason): unknown {
  if (cause instanceof StorageError || !(cause instanceof DOMException)) return cause;
  if (cause.name === 'NotFoundError') {
    return new StorageError('STORAGE_CORRUPTED', { reason: 'schema-mismatch' }, { cause });
  }
  if (UNAVAILABLE.has(cause.name))
    return new StorageError('STORAGE_UNAVAILABLE', { reason }, { cause });
  return cause;
}

/**
 * Starts one request with `start` (which may only call into the IndexedDB API) and settles with its result.
 *
 * A request on a transaction that has already ended fails at once: `TransactionInactiveError`, or
 * `InvalidStateError` once the transaction has finished. Inside `Store.read` that means the reader awaited
 * something other than the store and IndexedDB committed the transaction meanwhile: `STORAGE_UNAVAILABLE`
 * with `reason: 'transaction-inactive'`. Any other refusal is mapped by `toStorageError` (`request-failed`).
 * A request that fails later rejects with its `DOMException` as is; its error event is cancelled so that the
 * transaction is not aborted behind the caller's back: the caller decides (`commit` aborts, a read fails).
 */
export function request<T>(start: () => IDBRequest<T>): Promise<T> {
  let req: IDBRequest<T>;
  try {
    req = start();
  } catch (cause) {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a bug's own throw, unchanged
    return Promise.reject(startFailure(cause));
  }
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = (event) => {
      event.preventDefault();
      reject(req.error ?? new DOMException('The request failed', 'UnknownError'));
    };
  });
}

function startFailure(cause: unknown): unknown {
  if (isNamed(cause, 'TransactionInactiveError') || isNamed(cause, 'InvalidStateError')) {
    return new StorageError('STORAGE_UNAVAILABLE', { reason: 'transaction-inactive' }, { cause });
  }
  return toStorageError(cause, 'request-failed');
}

/** Why a connection no longer serves calls: `close()`, another connection's upgrade, or the browser. */
export type ClosedReason = Extract<
  StorageFailureReason,
  'closed' | 'version-change' | 'closed-by-browser'
>;

/**
 * Opens a transaction. On a closed connection (`InvalidStateError`) it is `STORAGE_UNAVAILABLE` with the reason
 * the connection gives (`closedBy`, `closed` when it does not know); a missing store is `schema-mismatch`;
 * another infrastructure failure is `transaction-failed`; a bad argument is a bug and is thrown unchanged.
 */
export function transaction(
  db: IDBDatabase,
  names: readonly string[],
  mode: IDBTransactionMode,
  closedBy: () => ClosedReason | undefined = () => undefined,
): IDBTransaction {
  try {
    return db.transaction([...names], mode);
  } catch (cause) {
    if (isNamed(cause, 'InvalidStateError')) {
      throw new StorageError('STORAGE_UNAVAILABLE', { reason: closedBy() ?? 'closed' }, { cause });
    }
    throw toStorageError(cause, 'transaction-failed');
  }
}
