import { ok } from '@edgepong/domain';
import { indexesOf, type IndexDef, type IndexKey, type IndexName } from '../shared/indexes.js';
import {
  RECORD_KINDS,
  type AnyRecord,
  type RecordKind,
  type RecordMap,
} from '../shared/records.js';
import type { ReadTx, RecordsByKind, Store } from '../shared/store.js';
import { applyChanges, emptyTables, replacedTables, type Tables } from './apply-changes.js';
import { compareKeys, entriesOf, matchesKey } from './index-keys.js';

/**
 * A `Store` in memory, for tests and benchmarks. Copy-on-write: a commit validates, applies to copies of the
 * touched tables and swaps them in, so a `read` keeps the frozen snapshot it started with (spec 4a §5.2);
 * `replaceAll` builds every table anew and swaps them all at once. While a `replaceAll` waits on its `within`,
 * later writes wait for it, as they queue behind IndexedDB's transaction over every store.
 * Records are deep-frozen once stored and handed out as they are.
 */
export function createInMemoryStore(): Store {
  let tables = emptyTables();
  // Settles when the `replaceAll` running its `within` ends, either way: later writes wait for it.
  let writing: Promise<void> | null = null;
  const commitNow: Store['commit'] = (changes) =>
    new Promise((resolve) => {
      const result = applyChanges(tables, changes.changes);
      if (result.ok) tables = result.value;
      resolve(result.ok ? ok(undefined) : result);
    });
  const replaceNow: Store['replaceAll'] = async (records, within) => {
    // Without `within` one swap: a failure throws before anything is swapped.
    if (within === undefined) {
      tables = replacedTables(records);
      return;
    }
    // Set before `within` runs: a write it starts itself waits too.
    let done = (): void => undefined;
    const settled = new Promise<void>((resolve) => {
      done = resolve;
    });
    writing = settled;
    try {
      const more = await within(snapshot(tables));
      tables = replacedTables(merged(records, more));
    } finally {
      writing = null;
      done();
    }
  };
  const store: Store = {
    read: (fn) => new Promise((resolve) => resolve(fn(snapshot(tables)))),
    commit: (changes) =>
      writing === null ? commitNow(changes) : writing.then(() => store.commit(changes)),
    replaceAll: (records, within) =>
      writing === null
        ? replaceNow(records, within)
        : writing.then(() => store.replaceAll(records, within)),
  };
  return store;
}

/** `records` with the records of `more` after them, kind by kind. */
function merged(records: RecordsByKind, more: RecordsByKind): RecordsByKind {
  const all: Partial<Record<RecordKind, readonly AnyRecord[]>> = { ...records };
  for (const kind of RECORD_KINDS) {
    const extra = more[kind];
    if (extra !== undefined) all[kind] = [...(records[kind] ?? []), ...extra];
  }
  return all;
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
    count: (kind) => Promise.resolve(tables[kind].size),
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
