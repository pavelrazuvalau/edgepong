import type { Result } from '@edgepong/domain';
import type { AppCoreErrorOf } from './app-core-error.js';
import type { ChangeSet } from './change-set.js';
import type { IndexKey, IndexName } from './indexes.js';
import type { RecordKind, RecordMap } from './records.js';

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
}
