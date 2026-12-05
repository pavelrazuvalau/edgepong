import type { Result } from '@edgepong/domain';
import type { AppCoreErrorOf } from './app-core-error.js';
import type { ChangeSet } from './change-set.js';
import type { IndexKey, IndexName } from './indexes.js';
import type { AnyRecord, RecordKind, RecordMap } from './records.js';

/**
 * Reads inside one `Store.read`: a consistent snapshot. Core code awaits nothing but `ReadTx` calls inside it
 * (an IndexedDB transaction ends at any other await). Readers are written once in the core over this port.
 */
export interface ReadTx {
  get<K extends RecordKind>(kind: K, id: string): Promise<RecordMap[K] | undefined>;
  /** Every record of `kind`, ordered by `id` (code-unit order). */
  all<K extends RecordKind>(kind: K): Promise<readonly RecordMap[K][]>;
  /** The records whose `index` key matches `key`, ordered by index key, then `id`. */
  byIndex<K extends RecordKind>(
    kind: K,
    index: IndexName<K>,
    key: IndexKey,
  ): Promise<readonly RecordMap[K][]>;
}

export type ConcurrentModification = AppCoreErrorOf<'CONCURRENT_MODIFICATION'>;

/**
 * The persistence port (spec 4a §5.2): a use case reads a snapshot, decides with pure code, then commits one
 * change set. `commit` applies all of it atomically or nothing: a version mismatch (of a write or of an `expect`
 * read check), a unique-index clash or a write to the append-only match event log returns
 * `CONCURRENT_MODIFICATION` naming at least the first conflicting record (a store may stop there: callers must
 * not depend on the count). Infrastructure failures throw `StorageError`.
 */
export interface Store {
  read<T>(fn: (tx: ReadTx) => Promise<T>): Promise<T>;
  commit(changes: ChangeSet): Promise<Result<void, ConcurrentModification>>;
  /**
   * Deletes every record of every kind and writes `records` (a kind left out ends empty), in one transaction
   * (spec 4b §6.4): the import's write. Versions and fields are stored as given — no `expectedVersion`, it is not
   * a change to current data. Every record is first checked against its schema (`invalid-record`), then written
   * in `RECORD_KINDS` order, each kind in the given order, with its keys and unique indexes kept
   * (`duplicate-key`, naming the first record that cannot be written): either throws `STORAGE_CORRUPTED` naming
   * the kind and id, and nothing changes. A read that started before sees the old data; a `commit` lands wholly
   * before (and is wiped) or after. Infrastructure failures throw `StorageError` with the cause.
   */
  replaceAll(records: Readonly<Partial<Record<RecordKind, readonly AnyRecord[]>>>): Promise<void>;
}
