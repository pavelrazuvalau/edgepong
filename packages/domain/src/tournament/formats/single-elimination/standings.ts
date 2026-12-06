import {
  isCompleteGame,
  type GameScore,
  type MatchOutcome,
  type PointsPerGame,
} from '../../../scoring/index.js';
import type { Side } from '../../../shared/side.js';
import type { Fixture, Standing } from '../../format.js';
import type { EntryId, FixtureId } from '../../ids.js';
import { loserOf, winnerOf } from './sides.js';

type Stats = Omit<Standing, 'entryId' | 'rank'>;

const emptyStats = (): Stats => ({
  played: 0,
  won: 0,
  lost: 0,
  matchPoints: 0,
  gamesWon: 0,
  gamesLost: 0,
  pointsWon: 0,
  pointsLost: 0,
  decidedBy: null,
  provisional: false,
});

/**
 * Finished games of an outcome: all of a played match; of a retirement or disqualification
 * all but the last, plus the last when it is complete at `pointsPerGame` (`isCompleteGame`).
 */
function finishedGames(outcome: MatchOutcome, pointsPerGame: PointsPerGame): readonly GameScore[] {
  if (outcome.kind === 'walkover') return [];
  const last = outcome.games.at(-1);
  if (outcome.kind === 'played' || (last !== undefined && isCompleteGame(last, pointsPerGame))) {
    return outcome.games;
  }
  return outcome.games.slice(0, -1);
}

/**
 * Knockout matches of each entry (byes are not played; walkovers are, with no games). Games
 * won/lost count finished games only; points count every listed game, the partial one too.
 */
function tally(fixtures: readonly Fixture[], pointsPerGame: PointsPerGame): Map<EntryId, Stats> {
  const stats = new Map<EntryId, Stats>();
  type Credit = { winner: Side; finished: readonly GameScore[]; games: readonly GameScore[] };
  const add = (id: EntryId | null, side: Side, { winner, finished, games }: Credit) => {
    if (id === null) return;
    const s = stats.get(id) ?? emptyStats();
    const [own, opp] = side === 'A' ? ([0, 1] as const) : ([1, 0] as const);
    stats.set(id, {
      ...s,
      played: s.played + 1,
      won: s.won + (side === winner ? 1 : 0),
      lost: s.lost + (side === winner ? 0 : 1),
      gamesWon: s.gamesWon + finished.filter((g) => g[own] > g[opp]).length,
      gamesLost: s.gamesLost + finished.filter((g) => g[opp] > g[own]).length,
      pointsWon: s.pointsWon + games.reduce((sum, g) => sum + g[own], 0),
      pointsLost: s.pointsLost + games.reduce((sum, g) => sum + g[opp], 0),
    });
  };
  for (const f of fixtures) {
    if (f.outcome === undefined) continue;
    const credit: Credit = {
      winner: f.outcome.winner,
      finished: finishedGames(f.outcome, pointsPerGame),
      games: f.outcome.kind === 'walkover' ? [] : f.outcome.games,
    };
    add(f.a, 'A', credit);
    add(f.b, 'B', credit);
  }
  return stats;
}

/**
 * Final ranks known so far, in bracket order: the final gives 1 and 2; the third-place
 * fixture (when it exists) gives 3 and 4, otherwise both semi-final losers are joint 3rd;
 * a loser in round r of R rounds ranks `size / 2^r + 1` (in an 8-draw quarter-final losers
 * are 5th). Entries still in the competition — or waiting for the third-place match — are
 * not listed.
 */
function ranks(fixtures: readonly Fixture[], third: Fixture | undefined): Map<EntryId, number> {
  const rounds = Math.max(0, ...fixtures.map((f) => f.round));
  const out = new Map<EntryId, number>();
  for (const f of fixtures) {
    const loser = loserOf(f);
    if (loser === null) continue;
    if (f.round === rounds) out.set(winnerOf(f) as EntryId, 1);
    if (f.round !== rounds - 1 || third === undefined) out.set(loser, 2 ** (rounds - f.round) + 1);
  }
  const thirdLoser = third === undefined ? null : loserOf(third);
  if (third !== undefined && thirdLoser !== null) {
    out.set(winnerOf(third) as EntryId, 3);
    out.set(thirdLoser, 4);
  }
  return out;
}

export function knockoutStandings(
  fixtures: readonly Fixture[],
  thirdId: FixtureId,
  pointsPerGame: PointsPerGame,
): Standing[] {
  const matches = fixtures.filter((f) => f.id !== thirdId);
  const third = fixtures.find((f) => f.id === thirdId);
  const stats = tally(fixtures, pointsPerGame);
  return [...ranks(matches, third)]
    .map(([entryId, rank]): Standing => ({
      entryId,
      rank,
      ...(stats.get(entryId) ?? emptyStats()),
    }))
    .sort((x, y) => x.rank - y.rank);
}
