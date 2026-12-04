import {
  appError,
  StorageError,
  type AnyRecord,
  type Change,
  type ChangeSet,
  type ExpectChange,
  type PutChange,
  type RecordConflict,
  type RecordKind,
  type RemoveChange,
  type ReplaceScopeChange,
  type Store,
} from '@edgepong/app-core';
import { parseRecord } from './read-tx.js';
import { isNamed, request, toStorageError, transaction } from './request.js';

type CommitResult = Awaited<ReturnType<Store['commit']>>;

const COMMITTED: CommitResult = { ok: true, value: undefined };

/** How a transaction ended: `error` is null when it completed or was aborted with `abort()`. */
interface Ending {
  readonly completed: boolean;
  readonly error: DOMException | null;
}

const endingOf = (tx: IDBTransaction): Promise<Ending> =>
  new Promise((resolve) => {
    tx.oncomplete = () => resolve({ completed: true, error: null });
    tx.onabort = () => resolve({ completed: false, error: tx.error });
  });

/**
 * `Store.commit` (spec 4a §5.2): every change in order in one `readwrite` transaction over the touched stores.
 * The first conflict — a version mismatch (of a write or of an `expect` read check), a write to the append-only
 * event log, a `ConstraintError` on a key or unique index — aborts the transaction and returns `CONCURRENT_MODIFICATION` with the conflicts found (a
 * transaction that already committed by itself throws `STORAGE_UNAVAILABLE { reason: 'transaction-finished' }`:
 * part of the set may be written).
 * A record that fails its schema aborts it and throws `STORAGE_CORRUPTED`; a failed request or a transaction
 * aborted by anything else throws `STORAGE_UNAVAILABLE` with the cause.
 */
export async function commit(db: IDBDatabase, changes: ChangeSet): Promise<CommitResult> {
  if (changes.isEmpty) return COMMITTED;
  const kinds = [...new Set(changes.changes.map((c) => c.kind))];
  const tx = transaction(db, kinds, 'readwrite');
  const ending = endingOf(tx);
  let conflicts: readonly RecordConflict[] = [];
  try {
    for (const change of changes.changes) {
      conflicts = await apply(tx.objectStore(change.kind), change);
      if (conflicts.length > 0) break;
    }
  } catch (cause) {
    // An AbortError means someone else already aborted the transaction: there is nothing left to abort.
    if (!isNamed(cause, 'AbortError')) safeAbort(tx);
    await ending;
    throw toStorageError(cause, 'request-failed');
  }
  if (conflicts.length > 0) {
    const unabortable = safeAbort(tx);
    const { completed } = await ending;
    // The transaction committed on its own before the conflict was found: what it holds is unknown.
    if (completed) {
      throw new StorageError(
        'STORAGE_UNAVAILABLE',
        { reason: 'transaction-finished' },
        { cause: unabortable },
      );
    }
    return { ok: false, error: appError('CONCURRENT_MODIFICATION', { conflicts }) };
  }
  const { completed, error } = await ending;
  if (completed) return COMMITTED;
  const cause = error ?? new DOMException('The transaction was aborted', 'AbortError');
  throw new StorageError('STORAGE_UNAVAILABLE', { reason: 'transaction-aborted' }, { cause });
}

/**
 * Aborts `tx`. A transaction that has already finished or started committing cannot be aborted: `abort()` throws
 * `InvalidStateError`, which is returned rather than thrown, so it never replaces the outcome the caller
 * reports (the caller tells a committed transaction apart by its ending). Returns null when the abort went
 * through; any other error propagates.
 */
export function safeAbort(tx: Pick<IDBTransaction, 'abort'>): DOMException | null {
  try {
    tx.abort();
    return null;
  } catch (cause) {
    if (isNamed(cause, 'InvalidStateError')) return cause as DOMException;
    throw cause;
  }
}

function apply(store: IDBObjectStore, change: Change): Promise<readonly RecordConflict[]> {
  if (change.op === 'put') return applyPut(store, change);
  if (change.op === 'remove') return applyRemove(store, change);
  if (change.op === 'expect') return applyExpect(store, change);
  return applyReplaceScope(store, change);
}

/** The stored version of `id`, or undefined when there is no such record. */
async function storedVersion(store: IDBObjectStore, id: string): Promise<unknown> {
  const current: unknown = await request(() => store.get(id));
  return current === undefined ? undefined : (current as { readonly version?: unknown }).version;
}

async function applyPut(
  store: IDBObjectStore,
  { kind, record, expectedVersion }: PutChange,
): Promise<readonly RecordConflict[]> {
  const version = await storedVersion(store, record.id);
  const versionOk = expectedVersion === null ? version === undefined : version === expectedVersion;
  // The match event log is append-only (spec 4a §5.4): an existing event is never replaced.
  const appendOnlyOk = kind !== 'matchEvent' || version === undefined;
  if (!versionOk || !appendOnlyOk) return [{ kind, id: record.id }];
  const value = validated(kind, record);
  return write(kind, record.id, () =>
    expectedVersion === null ? store.add(value) : store.put(value),
  );
}

async function applyRemove(
  store: IDBObjectStore,
  { kind, id, expectedVersion }: RemoveChange,
): Promise<readonly RecordConflict[]> {
  const version = await storedVersion(store, id);
  if (kind === 'matchEvent' || version !== expectedVersion) return [{ kind, id }];
  await request(() => store.delete(id));
  return [];
}

async function applyExpect(
  store: IDBObjectStore,
  { kind, id, expectedVersion }: ExpectChange,
): Promise<readonly RecordConflict[]> {
  return (await storedVersion(store, id)) === expectedVersion ? [] : [{ kind, id }];
}

async function applyReplaceScope(
  store: IDBObjectStore,
  { kind, leagueId, records }: ReplaceScopeChange,
): Promise<readonly RecordConflict[]> {
  // Validate first: a throw after the requests are placed would leave them unobserved.
  const values = records.map((r) => validated(kind, r));
  const keys = await request(() => store.index('byLeague').getAllKeys(leagueId));
  await Promise.all(keys.map((key) => request(() => store.delete(key))));
  // An id still taken belongs to another league (the builder rejects an id repeated within `records`).
  const results = await Promise.all(values.map((v) => write(kind, v.id, () => store.add(v))));
  return results.flat();
}

/** Runs the write `start`; a `ConstraintError` (the id or a unique index key is taken) is a conflict. */
async function write(
  kind: RecordKind,
  id: string,
  start: () => IDBRequest,
): Promise<readonly RecordConflict[]> {
  try {
    await request(start);
    return [];
  } catch (cause) {
    if (isNamed(cause, 'ConstraintError')) return [{ kind, id }];
    throw cause;
  }
}

/** `record` checked against its schema: the store never holds data it could not read back. */
const validated = (kind: RecordKind, record: AnyRecord): AnyRecord =>
  parseRecord(kind, record, { reason: 'invalid-record' });
