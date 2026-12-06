import { StorageError, type Store } from '@edgepong/app-core';
import { commit } from './commit.js';
import { MIGRATIONS } from './migrations.js';
import { openDatabase } from './open-database.js';
import { read } from './read-tx.js';
import { replaceAll } from './replace-all.js';
import type { ClosedReason } from './request.js';

export { DB_VERSION, MIGRATIONS, type Migration } from './migrations.js';

export interface OpenIndexedDbStoreOptions {
  /** The database name; `'edgepong'` by default. */
  readonly name?: string;
  /**
   * The IndexedDB to use; the host's `indexedDB` by default. Compound-index lookups build their key ranges with
   * the host's global `IDBKeyRange`, so a foreign factory must accept those ranges (e.g. both from the same
   * IndexedDB implementation).
   */
  readonly factory?: IDBFactory;
}

/** The app core's `Store` over IndexedDB, plus `close()` for its connection. */
export interface IndexedDbStore extends Store {
  close(): void;
}

/**
 * Opens the local-mode store (spec 4a §5.5, LM-1, LM-3): database `name`, migrated to `DB_VERSION`. Fails with
 * `StorageError` (see `openDatabase`); a host without IndexedDB is `STORAGE_UNAVAILABLE`,
 * `reason: 'no-indexeddb'`. Once the connection is closed every call throws `STORAGE_UNAVAILABLE` with the
 * reason it closed: `closed` after `close()`, `version-change` once another connection upgrades the database,
 * `closed-by-browser` when the browser closed it (e.g. the database was deleted or the disk failed).
 */
export async function openIndexedDbStore(
  opts: OpenIndexedDbStoreOptions = {},
): Promise<IndexedDbStore> {
  const factory = opts.factory ?? (globalThis as { readonly indexedDB?: IDBFactory }).indexedDB;
  if (factory === undefined) {
    throw new StorageError('STORAGE_UNAVAILABLE', { reason: 'no-indexeddb' });
  }
  const db = await openDatabase(factory, opts.name ?? 'edgepong', MIGRATIONS);
  // The first reason wins: `close()` from `onversionchange` must not report itself as an app close.
  let closedBy: ClosedReason | undefined;
  const closedReason = () => closedBy;
  db.onversionchange = () => {
    closedBy ??= 'version-change';
    db.close();
  };
  db.onclose = () => {
    closedBy ??= 'closed-by-browser';
  };
  return {
    read: (fn) => read(db, fn, closedReason),
    commit: (changes) => commit(db, changes, closedReason),
    replaceAll: (records, within) => replaceAll(db, records, within, closedReason),
    close: () => {
      closedBy ??= 'closed';
      db.close();
    },
  };
}
