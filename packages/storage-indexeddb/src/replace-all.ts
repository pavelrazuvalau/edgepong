import {
  RECORD_KINDS,
  StorageError,
  type AnyRecord,
  type RecordKind,
  type Store,
} from '@edgepong/app-core';
import { endingOf, failure } from './commit.js';
import { parseRecord } from './read-tx.js';
import { isNamed, request, transaction, type ClosedReason } from './request.js';

type Records = Parameters<Store['replaceAll']>[0];

interface Row {
  readonly kind: RecordKind;
  readonly value: AnyRecord;
}

/**
 * `Store.replaceAll` (spec 4b §6.4): every record is parsed with its schema first (`STORAGE_CORRUPTED`
 * `invalid-record`, nothing opened), then one `readwrite` transaction over every object store clears them all and
 * adds the records kind by kind in `RECORD_KINDS` order. A `ConstraintError` (a taken id or unique index key) is
 * `STORAGE_CORRUPTED { reason: 'duplicate-key' }` naming the record, with the `ConstraintError` as cause. Any
 * failure aborts the transaction, so the old data stays, and throws as `commit` maps it (an infrastructure
 * failure `STORAGE_UNAVAILABLE` with its cause, a bug's own error unchanged); a transaction aborted by someone else
 * after the last request is `transaction-aborted` with the transaction's error as cause.
 */
export async function replaceAll(
  db: IDBDatabase,
  records: Records,
  closedBy?: () => ClosedReason | undefined,
): Promise<void> {
  const rows: readonly Row[] = RECORD_KINDS.flatMap((kind) =>
    (records[kind] ?? []).map((r) => ({
      kind,
      value: parseRecord(kind, r, { reason: 'invalid-record' }),
    })),
  );
  const tx = transaction(db, RECORD_KINDS, 'readwrite', closedBy);
  const ending = endingOf(tx);
  try {
    // IndexedDB runs the requests of a transaction in the order they are placed: every clear, then the adds.
    await Promise.all([
      ...RECORD_KINDS.map((kind) => request(() => tx.objectStore(kind).clear())),
      ...rows.map((row) => add(tx, row)),
    ]);
  } catch (cause) {
    throw await failure(tx, ending, cause);
  }
  const { completed, error } = await ending;
  if (completed) return;
  const cause = error ?? new DOMException('The transaction was aborted', 'AbortError');
  throw new StorageError('STORAGE_UNAVAILABLE', { reason: 'transaction-aborted' }, { cause });
}

/** Adds one row; a taken id or unique index key is `duplicate-key` (validation makes it unreachable on import). */
async function add(tx: IDBTransaction, { kind, value }: Row): Promise<void> {
  try {
    await request(() => tx.objectStore(kind).add(value));
  } catch (cause) {
    if (!isNamed(cause, 'ConstraintError')) throw cause;
    const details = { kind, id: value.id, reason: 'duplicate-key' } as const;
    throw new StorageError('STORAGE_CORRUPTED', details, { cause });
  }
}
