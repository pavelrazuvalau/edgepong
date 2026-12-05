import { ok } from '@edgepong/domain';
import { indexesOf, type IndexDef, type IndexKey, type IndexName } from '../shared/indexes.js';
import type { AnyRecord, RecordKind, RecordMap } from '../shared/records.js';
import type { ReadTx, Store } from '../shared/store.js';
import { applyChanges, emptyTables, replacedTables, type Tables } from './apply-changes.js';
import { compareKeys, entriesOf, matchesKey } from './index-keys.js';

/**
 * A `Store` in memory, for tests and benchmarks. Copy-on-write: a commit validates, applies to copies of the
 * touched tables and swaps them in, so a `read` keeps the frozen snapshot it started with (spec 4a §5.2);
 * `replaceAll` builds every table anew and swaps them all at once.
 * Records are deep-frozen once stored and handed out as they are.
 */
export function createInMemoryStore(): Store {
  let tables = emptyTables();
  return {
    read: (fn) => new Promise((resolve) => resolve(fn(snapshot(tables)))),
    commit: (changes) =>
      new Promise((resolve) => {
        const result = applyChanges(tables, changes.changes);
        if (result.ok) tables = result.value;
        resolve(result.ok ? ok(undefined) : result);
      }),
    // One swap: a reader keeps the tables it started with; a failure throws before anything is swapped.
    replaceAll: (records) =>
      new Promise((resolve) => {
        tables = replacedTables(records);
        resolve();
      }),
  };
}

const byId = (a: AnyRecord, b: AnyRecord): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Every table of `kind` holds `RecordMap[kind]`: `applyChanges` validates each record with its kind's schema.
const tableOf = <K extends RecordKind>(tables: Tables, kind: K) =>
  tables[kind] as ReadonlyMap<string, RecordMap[K]>;

function snapshot(tables: Tables): ReadTx {
  return {
    get: (kind, id) => Promise.resolve(tableOf(tables, kind).get(id)),
    all: (kind) => Promise.resolve([...tableOf(tables, kind).values()].sort(byId)),
    byIndex: (kind, index, key) =>
      Promise.resolve(lookup([...tableOf(tables, kind).values()], indexDef(kind, index), key)),
  };
}

function indexDef<K extends RecordKind>(kind: K, index: IndexName<K>): IndexDef {
  const def = indexesOf(kind).find(([name]) => name === index)?.[1];
  if (def === undefined) throw new Error(`no index ${kind}.${index}`);
  return def;
}

function lookup<R extends AnyRecord>(records: readonly R[], def: IndexDef, key: IndexKey): R[] {
  const hits = records.flatMap((record) => {
    const entry = entriesOf(record, def).find((e) => matchesKey(e, key, def));
    return entry === undefined ? [] : [{ entry, record }];
  });
  hits.sort((x, y) => compareKeys(x.entry, y.entry) || byId(x.record, y.record));
  return hits.map((h) => h.record);
}
