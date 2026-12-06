import {
  RECORD_KINDS,
  StorageError,
  type AnyRecord,
  type ReadTx,
  type RecordKind,
  type RecordsByKind,
} from '@edgepong/app-core';
import { endingOf, failure } from './commit.js';
import { parseRecord, readTx } from './read-tx.js';
import { isNamed, request, transaction, type ClosedReason } from './request.js';

interface Row {
  readonly kind: RecordKind;
  readonly value: AnyRecord;
}

/** `records` parsed with their schemas (`STORAGE_CORRUPTED` `invalid-record`), by kind in the given order. */
const parsed = (records: RecordsByKind): ReadonlyMap<RecordKind, readonly Row[]> =>
  new Map(
    RECORD_KINDS.map((kind) => [
      kind,
      (records[kind] ?? []).map((r) => ({
        kind,
        value: parseRecord(kind, r, { reason: 'invalid-record' }),
      })),
    ]),
  );

/** The rows of `given`, then those of `more`, kind by kind in `RECORD_KINDS` order. */
const rowsOf = (
  given: ReadonlyMap<RecordKind, readonly Row[]>,
  more: ReadonlyMap<RecordKind, readonly Row[]>,
): readonly Row[] =>
  RECORD_KINDS.flatMap((kind) => [...(given.get(kind) ?? []), ...(more.get(kind) ?? [])]);

/**
 * `Store.replaceAll` (spec 4b §6.4): every given record is parsed with its schema first (`STORAGE_CORRUPTED`
 * `invalid-record`, nothing opened), then one `readwrite` transaction over every object store runs `within` (its
 * reads are requests of that transaction; its records are parsed the same way), clears every store and adds the
 * records kind by kind in `RECORD_KINDS` order. A `ConstraintError` (a taken id or unique index key) is
 * `STORAGE_CORRUPTED { reason: 'duplicate-key' }` naming the record, with the `ConstraintError` as cause. Any
 * failure — `within`'s included — aborts the transaction, so the old data stays, and throws as `commit` maps it
 * (an infrastructure failure `STORAGE_UNAVAILABLE` with its cause, a bug's own error or a `StorageError`
 * unchanged); a transaction aborted by someone else after the last request is `transaction-aborted` with the
 * transaction's error as cause.
 */
export async function replaceAll(
  db: IDBDatabase,
  records: RecordsByKind,
  within?: (tx: ReadTx) => Promise<RecordsByKind>,
  closedBy?: () => ClosedReason | undefined,
): Promise<void> {
  const given = parsed(records);
  const tx = transaction(db, RECORD_KINDS, 'readwrite', closedBy);
  const ending = endingOf(tx);
  try {
    const more =
      within === undefined
        ? new Map<RecordKind, readonly Row[]>()
        : parsed(await within(readTx(tx)));
    // IndexedDB runs the requests of a transaction in the order they are placed: every clear, then the adds.
    await Promise.all([
      ...RECORD_KINDS.map((kind) => request(() => tx.objectStore(kind).clear())),
      ...rowsOf(given, more).map((row) => add(tx, row)),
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
