import type { RecordKind } from '../shared/records.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx, Store } from '../shared/store.js';

/**
 * `inner` with the stored record `kind`/`id` unreadable, as a store that parses on read reports a record that
 * fails its schema (spec files only): `get`, `all` and `byIndex` throw `STORAGE_CORRUPTED { kind, id }` when
 * they would return it; `count` still counts it. Once a `replaceAll` has written, the record is gone with the
 * rest of the old data and reads work again.
 */
export function corruptingStore(inner: Store, kind: RecordKind, id: string): Store {
  let replaced = false;
  const corrupt = (k: RecordKind, ids: readonly string[]): void => {
    if (!replaced && k === kind && ids.includes(id)) {
      throw new StorageError('STORAGE_CORRUPTED', { kind, id });
    }
  };
  const wrap = (tx: ReadTx): ReadTx => ({
    get: async (k, key) => {
      const found = await tx.get(k, key);
      if (found !== undefined) corrupt(k, [found.id]);
      return found;
    },
    all: async (k) => {
      const rows = await tx.all(k);
      corrupt(
        k,
        rows.map((r) => r.id),
      );
      return rows;
    },
    byIndex: async (k, index, key) => {
      const rows = await tx.byIndex(k, index, key);
      corrupt(
        k,
        rows.map((r) => r.id),
      );
      return rows;
    },
    count: (k) => tx.count(k),
  });
  return {
    read: (fn) => inner.read((tx) => fn(wrap(tx))),
    commit: (changes) => inner.commit(changes),
    replaceAll: async (records, within) => {
      await inner.replaceAll(records, within && ((tx) => within(wrap(tx))));
      replaced = true;
    },
  };
}
