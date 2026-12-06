import { err, ok, type Result } from '@edgepong/domain';
import type { z } from 'zod';
import { appError, type RecordConflict } from '../shared/app-core-error.js';
import type {
  Change,
  ExpectChange,
  PutChange,
  RemoveChange,
  ReplaceScopeChange,
} from '../shared/change-set.js';
import { indexesOf } from '../shared/indexes.js';
import {
  RECORD_KINDS,
  RECORD_SCHEMAS,
  type AnyRecord,
  type RecordKind,
} from '../shared/records.js';
import { StorageError } from '../shared/storage-error.js';
import type { ConcurrentModification } from '../shared/store.js';
import { compareKeys, entriesOf } from './index-keys.js';

/** One immutable map per kind; a commit builds new maps and never touches the ones a reader holds. */
export type Tables = Readonly<Record<RecordKind, ReadonlyMap<string, AnyRecord>>>;
type Table = Map<string, AnyRecord>;

export function emptyTables(): Tables {
  const none: ReadonlyMap<string, AnyRecord> = new Map();
  return {
    player: none,
    localProfile: none,
    league: none,
    membership: none,
    match: none,
    matchEvent: none,
    leagueHistory: none,
    ratingEntry: none,
    ratingStanding: none,
    ratingState: none,
    tournament: none,
    tournamentEntry: none,
    tournamentHistory: none,
  };
}

/**
 * Applies `changes` in order to copies of the touched tables. Any conflict rejects the whole set (the copies
 * are dropped); otherwise returns the new tables. A record that fails its schema throws `STORAGE_CORRUPTED`:
 * the store never holds data it could not read back.
 */
export function applyChanges(
  tables: Tables,
  changes: readonly Change[],
): Result<Tables, ConcurrentModification> {
  const draft = new Map<RecordKind, Table>();
  const tableOf = (kind: RecordKind): Table => {
    const table = draft.get(kind) ?? new Map(tables[kind]);
    draft.set(kind, table);
    return table;
  };
  const conflicts = changes.flatMap((change) => {
    const table = tableOf(change.kind);
    if (change.op === 'put') return applyPut(table, change);
    if (change.op === 'remove') return applyRemove(table, change);
    if (change.op === 'expect') return applyExpect(table, change);
    return applyReplaceScope(table, change);
  });
  if (conflicts.length > 0) return err(appError('CONCURRENT_MODIFICATION', { conflicts }));
  return ok({ ...tables, ...Object.fromEntries(draft) });
}

/**
 * The tables of `Store.replaceAll`: every given record checked against its schema first, then stored kind by kind
 * (`RECORD_KINDS` order); a taken id or unique index key throws `STORAGE_CORRUPTED { reason: 'duplicate-key' }`.
 */
export function replacedTables(
  records: Readonly<Partial<Record<RecordKind, readonly AnyRecord[]>>>,
): Tables {
  const given = RECORD_KINDS.map(
    (kind) => [kind, (records[kind] ?? []).map((r) => validated(kind, r))] as const,
  );
  const tables: Partial<Record<RecordKind, ReadonlyMap<string, AnyRecord>>> = {};
  for (const [kind, rows] of given) {
    const table: Table = new Map();
    for (const record of rows) {
      if (table.has(record.id) || clashesOnUniqueIndex(table, kind, record)) {
        const details = { kind, id: record.id, reason: 'duplicate-key' } as const;
        throw new StorageError('STORAGE_CORRUPTED', details);
      }
      table.set(record.id, record);
    }
    tables[kind] = table;
  }
  return { ...emptyTables(), ...tables };
}

function applyPut(table: Table, { kind, record, expectedVersion }: PutChange): RecordConflict[] {
  const current = table.get(record.id);
  const versionOk =
    expectedVersion === null ? current === undefined : current?.version === expectedVersion;
  // The match event log is append-only (spec 4a §5.4): an existing event is never replaced.
  const appendOnlyOk = kind !== 'matchEvent' || current === undefined;
  if (!versionOk || !appendOnlyOk) return [{ kind, id: record.id }];
  return store(table, kind, record);
}

function applyRemove(table: Table, { kind, id, expectedVersion }: RemoveChange): RecordConflict[] {
  if (kind === 'matchEvent' || table.get(id)?.version !== expectedVersion) return [{ kind, id }];
  table.delete(id);
  return [];
}

function applyExpect(table: Table, { kind, id, expectedVersion }: ExpectChange): RecordConflict[] {
  return table.get(id)?.version === expectedVersion ? [] : [{ kind, id }];
}

function applyReplaceScope(
  table: Table,
  { kind, leagueId, records }: ReplaceScopeChange,
): RecordConflict[] {
  for (const [id, r] of table) if ('leagueId' in r && r.leagueId === leagueId) table.delete(id);
  // An id still present belongs to another league (the builder rejects an id repeated within `records`).
  return records.flatMap((r) => (table.has(r.id) ? [{ kind, id: r.id }] : store(table, kind, r)));
}

function store(table: Table, kind: RecordKind, record: AnyRecord): RecordConflict[] {
  const stored = validated(kind, record);
  if (clashesOnUniqueIndex(table, kind, stored)) return [{ kind, id: record.id }];
  table.set(stored.id, stored);
  return [];
}

function validated(kind: RecordKind, record: AnyRecord): AnyRecord {
  const schema: z.ZodType<AnyRecord> = RECORD_SCHEMAS[kind];
  const parsed = schema.safeParse(record);
  if (!parsed.success) {
    const details = { kind, id: record.id, reason: 'invalid-record' } as const;
    throw new StorageError('STORAGE_CORRUPTED', details, { cause: parsed.error });
  }
  deepFreeze(parsed.data);
  return parsed.data;
}

function clashesOnUniqueIndex(table: Table, kind: RecordKind, record: AnyRecord): boolean {
  return indexesOf(kind).some(
    ([, def]) =>
      def.unique === true &&
      entriesOf(record, def).some((entry) =>
        [...table.values()].some(
          (other) =>
            other.id !== record.id &&
            entriesOf(other, def).some((e) => compareKeys(e, entry) === 0),
        ),
      ),
  );
}

function deepFreeze(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  for (const child of Object.values(value)) deepFreeze(child);
  Object.freeze(value);
}
