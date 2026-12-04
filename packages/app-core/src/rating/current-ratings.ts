import type { LeagueRecord } from '../leagues/league.record.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import {
  entryFields,
  paramsHash,
  project,
  type ProjectedEntry,
  type ProjectedStanding,
} from './project.js';
import { history, type RatedHistory } from './rated-history-port.js';
import type { RatingStateRecord } from './rating-state.record.js';

/**
 * Whether the stored projection reflects the league's history and params now (spec 4a §5.3): its watermark
 * equals `leagueHistory.version` and its params hash the league's. Without a `ratingState` the league is
 * current only while it has no history either (version 0): nothing to project.
 */
export const isCurrent = (
  state: RatingStateRecord | undefined,
  historyVersion: number,
  hash: string,
): boolean =>
  state === undefined
    ? historyVersion === 0
    : state.appliedHistoryVersion === historyVersion && state.calculatorParamsHash === hash;

/** A rating entry with the time of its match. */
export interface DatedEntry extends ProjectedEntry {
  readonly playedAt: number;
}

/** A league's rating as queries show it: stored when current, else recomputed in memory (`fresh: false`). */
export interface CurrentRatings {
  readonly fresh: boolean;
  /** In play order (`playedAt`, then match id), per match in stored or computed order. */
  readonly entries: readonly DatedEntry[];
  readonly standings: readonly ProjectedStanding[];
}

/**
 * Reads the rating of `league` for a query (spec 4a §5.3): the stored projection when it is current, otherwise
 * a full recompute in memory. Never writes. A stored entry whose match is not in the rated history is corrupt
 * level-2 data (`STORAGE_CORRUPTED`).
 */
export async function currentRatings(
  tx: ReadTx,
  league: Pick<LeagueRecord, 'id' | 'rating'>,
): Promise<CurrentRatings> {
  const rated = await history.load(tx, league.id);
  const state = await tx.get('ratingState', league.id);
  if (!isCurrent(state, rated.version, paramsHash(league.rating))) {
    const p = project(league, rated);
    return { fresh: false, entries: dated(p.entries, rated), standings: p.standings };
  }
  const entries = await tx.byIndex('ratingEntry', 'byLeague', league.id);
  const standings = await tx.byIndex('ratingStanding', 'byLeague', league.id);
  return { fresh: true, entries: dated(entries, rated), standings };
}

/** `entries` with the time of their match, in play order. */
function dated(entries: readonly ProjectedEntry[], rated: RatedHistory): readonly DatedEntry[] {
  const position = new Map(rated.matches.map((m, i) => [m.matchId, { i, playedAt: m.playedAt }]));
  const placed = entries.map((e) => {
    const at = position.get(e.matchId);
    if (at === undefined) {
      throw new StorageError('STORAGE_CORRUPTED', {
        kind: 'ratingEntry',
        id: e.id,
        reason: 'match not in the rated history',
      });
    }
    return { at: at.i, entry: { ...entryFields(e), playedAt: at.playedAt } };
  });
  return placed.sort((x, y) => x.at - y.at).map((p) => p.entry);
}
