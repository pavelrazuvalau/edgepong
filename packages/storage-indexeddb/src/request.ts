import { StorageError, type StorageFailureReason } from '@edgepong/app-core';

/** Whether `e` is an error (a `DOMException` from IndexedDB) named `name`. */
export const isNamed = (e: unknown, name: string): boolean =>
  typeof e === 'object' && e !== null && (e as { readonly name?: unknown }).name === name;

/** `cause` as a `StorageError`: one already is, anything else is `STORAGE_UNAVAILABLE` with `reason`. */
export const toStorageError = (cause: unknown, reason: StorageFailureReason): StorageError =>
  cause instanceof StorageError
    ? cause
    : new StorageError('STORAGE_UNAVAILABLE', { reason }, { cause });

/**
 * Starts one request with `start` (which may only call into the IndexedDB API) and settles with its result.
 *
 * A request on a transaction that has already ended fails at once: `TransactionInactiveError`, or
 * `InvalidStateError` once the transaction has finished. Inside `Store.read` that means the reader awaited
 * something other than the store and IndexedDB committed the transaction meanwhile: `STORAGE_UNAVAILABLE`
 * with `reason: 'transaction-inactive'`. A request that fails later rejects with its `DOMException`; its error
 * event is cancelled so that the transaction is not aborted behind the caller's back: the caller decides
 * (`commit` aborts, a read fails).
 */
export function request<T>(start: () => IDBRequest<T>): Promise<T> {
  let req: IDBRequest<T>;
  try {
    req = start();
  } catch (cause) {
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

function startFailure(cause: unknown): Error {
  if (isNamed(cause, 'TransactionInactiveError') || isNamed(cause, 'InvalidStateError')) {
    return new StorageError('STORAGE_UNAVAILABLE', { reason: 'transaction-inactive' }, { cause });
  }
  return cause instanceof Error ? cause : new Error('The request could not start', { cause });
}

/** Opens a transaction; a closed connection (`InvalidStateError`) is `reason: 'closed'`. */
export function transaction(
  db: IDBDatabase,
  names: readonly string[],
  mode: IDBTransactionMode,
): IDBTransaction {
  try {
    return db.transaction([...names], mode);
  } catch (cause) {
    const reason = isNamed(cause, 'InvalidStateError') ? 'closed' : 'transaction-failed';
    throw new StorageError('STORAGE_UNAVAILABLE', { reason }, { cause });
  }
}
