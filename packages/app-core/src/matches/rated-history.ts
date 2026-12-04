import type { RatedMatch } from '@edgepong/domain/rating';
import type { LeagueId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';
import type { MatchRecord } from './match.record.js';
import { countsForRating } from './ratability.js';

/**
 * The input of a league's rating (spec 4a §5.3): the matches that count now and the history watermark they
 * belong to. `version` is the league's `leagueHistory.version`, 0 while the league has no history record.
 */
export interface RatedHistory {
  readonly version: number;
  /** Ordered by `playedAt`, then match id (code-unit order). */
  readonly matches: readonly RatedMatch[];
}

/** How `rating` reads match history: implemented by `matches`, the owner of the records. */
export interface RatedHistoryPort {
  load(tx: ReadTx, leagueId: LeagueId): Promise<RatedHistory>;
}

const inPlayOrder = (x: RatedMatch, y: RatedMatch): number =>
  x.playedAt - y.playedAt || (x.matchId < y.matchId ? -1 : x.matchId > y.matchId ? 1 : 0);

/** The rated match of `m`, or null when it does not count (friendly, deleted, no or unratable outcome). */
function toRated(m: MatchRecord): RatedMatch | null {
  if (m.outcome === null || !countsForRating(m)) return null;
  return { matchId: m.id, playedAt: m.playedAt, a: m.a, b: m.b, winner: m.outcome.winner };
}

export const ratedHistory: RatedHistoryPort = {
  load: async (tx, leagueId) => {
    const history = await tx.get('leagueHistory', leagueId);
    const matches = await tx.byIndex('match', 'byLeague', leagueId);
    return {
      version: history?.version ?? 0,
      matches: matches.flatMap((m) => toRated(m) ?? []).sort(inPlayOrder),
    };
  },
};
