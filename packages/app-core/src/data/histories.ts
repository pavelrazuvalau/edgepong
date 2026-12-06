import type { AnyRecord, RecordKind } from '../shared/records.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import type { ValidatedSnapshot } from './exported-kinds.js';

export type HistoryKind = Extract<RecordKind, 'leagueHistory' | 'tournamentHistory'>;

/** A device history row that fails its schema: its watermark restarts at the clock. */
export interface UnreadableHistory {
  readonly kind: HistoryKind;
  readonly id: string;
}

/** The rebuilt watermarks an import writes next to the file's records, and the device rows it could not read. */
export interface RebuiltHistories {
  readonly records: { readonly [K in HistoryKind]: readonly AnyRecord[] };
  readonly unreadable: readonly UnreadableHistory[];
}

/** The device's row of `kind` for `id`, or `'unreadable'` when it is stored but fails its schema. */
async function current(
  tx: ReadTx,
  kind: HistoryKind,
  id: string,
): Promise<AnyRecord | undefined | 'unreadable'> {
  try {
    return await tx.get(kind, id);
  } catch (thrown) {
    if (thrown instanceof StorageError && thrown.code === 'STORAGE_CORRUPTED') return 'unreadable';
    throw thrown;
  }
}

/**
 * The watermarks of `kind` for `ids`, each moved forward: the device's version + 1 (0 without one). An
 * unreadable row's version is unknown, so it restarts at `now` and is added to `unreadable`: a history version
 * counts the changes of one league or tournament, one per write, and stays far below the epoch-ms clock, so `now`
 * cannot repeat a version seen before.
 */
async function forward(
  tx: ReadTx,
  now: number,
  { kind, ids }: { readonly kind: HistoryKind; readonly ids: readonly string[] },
  unreadable: UnreadableHistory[],
): Promise<readonly AnyRecord[]> {
  const rebuilt: AnyRecord[] = [];
  for (const id of ids) {
    const row = await current(tx, kind, id);
    if (row === 'unreadable') unreadable.push({ kind, id });
    const known = row === 'unreadable' ? undefined : row;
    const version = row === 'unreadable' ? now : (known?.version ?? 0) + 1;
    rebuilt.push({ id, version, createdAt: known?.createdAt ?? now, updatedAt: now } as AnyRecord);
  }
  return rebuilt;
}

/**
 * The `leagueHistory` of every league and the `tournamentHistory` of every tournament of the file (spec 4b §6.1),
 * read in `tx` — the import's `replaceAll` transaction, so no commit lands between this read and the write — and
 * each rebuilt forward, so a view version seen before the import is never reused for different data. They are
 * not exported (no user data, not derivable), and a history version only orders changes, so any fresh value works.
 */
export async function rebuiltHistories(
  tx: ReadTx,
  snapshot: ValidatedSnapshot,
  now: number,
): Promise<RebuiltHistories> {
  const unreadable: UnreadableHistory[] = [];
  const leagues = { kind: 'leagueHistory', ids: snapshot.league.map((l) => l.id) } as const;
  const tournaments = {
    kind: 'tournamentHistory',
    ids: snapshot.tournament.map((t) => t.id),
  } as const;
  return {
    records: {
      leagueHistory: await forward(tx, now, leagues, unreadable),
      tournamentHistory: await forward(tx, now, tournaments, unreadable),
    },
    unreadable,
  };
}
