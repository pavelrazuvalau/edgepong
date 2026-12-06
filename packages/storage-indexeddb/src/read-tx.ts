import {
  indexesOf,
  isUuidV7,
  LOCAL_PROFILE_ID,
  RECORD_KINDS,
  RECORD_SCHEMAS,
  StorageError,
  type IndexDef,
  type IndexKey,
  type IndexName,
  type ReadTx,
  type RecordKind,
  type RecordMap,
  type StorageErrorDetails,
} from '@edgepong/app-core';
import { request, toStorageError, transaction, type ClosedReason } from './request.js';

/** The part of a Zod schema used here (the package parses with app-core's schemas, never builds one). */
interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
}

/** A well-formed record id: a UUID v7, UUID v7s joined by `:` (rating rows), or the local profile's id. */
const isRecordId = (id: unknown): id is string =>
  typeof id === 'string' && (id === LOCAL_PROFILE_ID || id.split(':').every(isUuidV7));

/**
 * The id of a raw stored value for the error details, or `'<invalid>'`: a corrupt id may be any text, and error
 * details reach the logs, which carry ids only (07 §4).
 */
const idOf = (raw: unknown): string => {
  const id: unknown =
    typeof raw === 'object' && raw !== null ? (raw as { readonly id?: unknown }).id : undefined;
  return isRecordId(id) ? id : '<invalid>';
};

/**
 * `raw` parsed with the schema of `kind`. A record that fails it is never skipped: `STORAGE_CORRUPTED` with
 * `kind`, `id` and `details`, the Zod error as `cause`.
 */
export function parseRecord<K extends RecordKind>(
  kind: K,
  raw: unknown,
  details: StorageErrorDetails = {},
): RecordMap[K] {
  // Each schema of RECORD_SCHEMAS parses to RecordMap[K]; TypeScript cannot pick it for a generic K.
  const schema = RECORD_SCHEMAS[kind] as unknown as Schema<RecordMap[K]>;
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const at = { kind, id: idOf(raw), ...details };
  throw new StorageError('STORAGE_CORRUPTED', at, { cause: parsed.error });
}

/** A request of a read; a failure is mapped by `toStorageError` (a bug's own error passes unchanged). */
const lookup = <T>(start: () => IDBRequest<T>): Promise<T> =>
  request(start).catch((cause: unknown) => {
    throw toStorageError(cause, 'request-failed');
  });

function indexDef(kind: RecordKind, index: string): IndexDef {
  const def = indexesOf(kind).find(([name]) => name === index)?.[1];
  if (def === undefined) throw new Error(`no index ${kind}.${index}`);
  return def;
}

/**
 * The query for `key` on an index: the key itself, or for a prefix of a compound key the range of every key
 * that starts with it (`[]` sorts after every string and number).
 */
function queryOf(def: IndexDef, key: IndexKey): IDBValidKey | IDBKeyRange {
  if (typeof def.keyPath === 'string') return key as IDBValidKey;
  const prefix = typeof key === 'object' ? [...key] : [key];
  if (prefix.length >= def.keyPath.length) return prefix;
  return IDBKeyRange.bound(prefix, [...prefix, []]);
}

/** The `ReadTx` over one IndexedDB transaction: every method is one request, every record it returns is parsed. */
export function readTx(tx: IDBTransaction): ReadTx {
  return {
    async get<K extends RecordKind>(kind: K, id: string) {
      const raw: unknown = await lookup(() => tx.objectStore(kind).get(id));
      return raw === undefined ? undefined : parseRecord(kind, raw);
    },
    async all<K extends RecordKind>(kind: K) {
      const raws: unknown[] = await lookup(() => tx.objectStore(kind).getAll());
      return raws.map((raw) => parseRecord(kind, raw));
    },
    async byIndex<K extends RecordKind>(kind: K, index: IndexName<K>, key: IndexKey) {
      const def = indexDef(kind, index);
      // The key range is built inside the request: a key IndexedDB refuses (DataError) fails like one.
      const raws: unknown[] = await lookup(() =>
        tx.objectStore(kind).index(index).getAll(queryOf(def, key)),
      );
      return raws.map((raw) => parseRecord(kind, raw));
    },
    // Counted by the store, never read: a record that fails its schema counts too.
    count: (kind) => lookup(() => tx.objectStore(kind).count()),
  };
}

/**
 * `Store.read`: `fn` runs over one `readonly` transaction on every store, a consistent snapshot. It may await
 * only `ReadTx` calls: IndexedDB commits the transaction at any other await.
 */
export async function read<T>(
  db: IDBDatabase,
  fn: (tx: ReadTx) => Promise<T>,
  closedBy?: () => ClosedReason | undefined,
): Promise<T> {
  return fn(readTx(transaction(db, RECORD_KINDS, 'readonly', closedBy)));
}
