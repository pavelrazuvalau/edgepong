import type { IndexDef, IndexKey, IndexKeyPart } from '../shared/indexes.js';
import type { AnyRecord } from '../shared/records.js';

const isPart = (v: unknown): v is IndexKeyPart =>
  typeof v === 'string' || (typeof v === 'number' && !Number.isNaN(v));

const isList = (k: IndexKey): k is readonly IndexKeyPart[] => typeof k === 'object';

/**
 * The value at key path `path` of `record`, resolved as IndexedDB does: a dotted path walks nested objects, and
 * a missing or null step yields undefined (the record then has no entry in the index).
 */
const field = (record: AnyRecord, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, step) =>
        typeof value === 'object' && value !== null
          ? (value as Readonly<Record<string, unknown>>)[step]
          : undefined,
      record,
    );

/**
 * The entries `record` has in index `def`, as IndexedDB stores them: one key, one per distinct element of a
 * multi-entry array, or none when a key part is missing or not a string/number.
 */
export function entriesOf(record: AnyRecord, def: IndexDef): readonly IndexKey[] {
  const { keyPath } = def;
  if (typeof keyPath !== 'string') {
    const parts = keyPath.map((name) => field(record, name));
    return parts.every(isPart) ? [parts] : [];
  }
  const value = field(record, keyPath);
  if (def.multiEntry === true && Array.isArray(value)) {
    return [...new Set(value.filter(isPart))];
  }
  return isPart(value) ? [value] : [];
}

const rank = (k: IndexKey): number => (isList(k) ? 2 : typeof k === 'string' ? 1 : 0);
const order = <T extends IndexKeyPart>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0);

/** IndexedDB key order: numbers < strings (code-unit order) < arrays (element by element). */
export function compareKeys(a: IndexKey, b: IndexKey): number {
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (!isList(a) || !isList(b)) return order(a as IndexKeyPart, b as IndexKeyPart);
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const c = compareKeys(a[i] as IndexKeyPart, b[i] as IndexKeyPart);
    if (c !== 0) return c;
  }
  return a.length - b.length;
}

/** Whether index entry `entry` matches lookup `key`: equal, or for a compound index a prefix of it. */
export function matchesKey(entry: IndexKey, key: IndexKey, def: IndexDef): boolean {
  if (typeof def.keyPath === 'string' || !isList(entry)) return compareKeys(entry, key) === 0;
  const prefix = isList(key) ? key : [key];
  return prefix.length <= entry.length && compareKeys(entry.slice(0, prefix.length), prefix) === 0;
}
