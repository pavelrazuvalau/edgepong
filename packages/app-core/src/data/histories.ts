import type { AnyRecord, RecordKind } from '../shared/records.js';
import type { ReadTx } from '../shared/store.js';
import type { ValidatedSnapshot } from './exported-kinds.js';

type HistoryKind = Extract<RecordKind, 'leagueHistory' | 'tournamentHistory'>;

/** The rebuilt watermarks an import writes next to the file's records. */
export type RebuiltHistories = { readonly [K in HistoryKind]: readonly AnyRecord[] };

/** One watermark moved forward: the device's version for the id (0 without one) + 1. */
async function forward(
  tx: ReadTx,
  kind: HistoryKind,
  ids: readonly string[],
  now: number,
): Promise<readonly AnyRecord[]> {
  const rebuilt: AnyRecord[] = [];
  for (const id of ids) {
    const current = await tx.get(kind, id);
    rebuilt.push({
      id,
      version: (current?.version ?? 0) + 1,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    } as AnyRecord);
  }
  return rebuilt;
}

/**
 * The `leagueHistory` of every league and the `tournamentHistory` of every tournament of the file (spec 4b §6.1),
 * read in `tx` before the import writes: each is rebuilt forward — the device's current version for that id, 0
 * if none, + 1 — so a view version seen before the import is never reused for different data. They are not
 * exported (no user data, not derivable), and a history version only orders changes, so any fresh value works.
 */
export async function rebuiltHistories(
  tx: ReadTx,
  snapshot: ValidatedSnapshot,
  now: number,
): Promise<RebuiltHistories> {
  return {
    leagueHistory: await forward(
      tx,
      'leagueHistory',
      snapshot.league.map((l) => l.id),
      now,
    ),
    tournamentHistory: await forward(
      tx,
      'tournamentHistory',
      snapshot.tournament.map((t) => t.id),
      now,
    ),
  };
}
