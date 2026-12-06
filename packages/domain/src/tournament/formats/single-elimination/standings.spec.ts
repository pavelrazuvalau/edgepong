import { describe, expect, it } from 'vitest';
import type { GameScore, GamesToWin, MatchOutcome, MatchRules } from '../../../scoring/index.js';
import { seededRandom } from '../../../shared/random.js';
import type { Fixture, SeededEntry, Standing } from '../../format.js';
import type { EntryId, StageId } from '../../ids.js';
import { singleElimination, type KnockoutState } from './format.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const stage = 'ko' as StageId;
const entries = (n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `e${i + 1}` as EntryId, seed: i + 1 }));
/** Games of a played match, from the winner's view. */
const games: GameScore[] = [
  [11, 5],
  [9, 11],
  [11, 7],
];

function init(n: number, thirdPlace: boolean, rules: MatchRules = ittf(2)): KnockoutState {
  const config = { thirdPlace, rules };
  const res = singleElimination.initialize(stage, entries(n), config, seededRandom('st'));
  if (!res.ok) throw new Error(`init: ${res.error.code}`);
  return res.value;
}

const seedOf = (id: EntryId | null): number => Number(id?.slice(1));

/** Outcome of `f` won by the better seed: played (games from the winner's view) or walkover. */
function favourite(f: Fixture, kind: 'played' | 'walkover'): MatchOutcome {
  const winner = seedOf(f.a) < seedOf(f.b) ? 'A' : 'B';
  if (kind === 'walkover') return { kind, winner };
  return {
    kind,
    winner,
    games: winner === 'A' ? games : games.map(([x, y]): GameScore => [y, x]),
  };
}

/** Plays every pending fixture picked by `pick`; the better seed always wins. */
function play(
  state: KnockoutState,
  pick: (f: Fixture) => boolean,
  kind: 'played' | 'walkover' = 'played',
): KnockoutState {
  let s = state;
  for (const f of singleElimination.pendingFixtures(s).filter(pick)) {
    const res = singleElimination.applyResult(s, { fixtureId: f.id, outcome: favourite(f, kind) });
    if (!res.ok) throw new Error(`apply ${f.id}: ${res.error.code}`);
    s = res.value;
  }
  return s;
}
const round = (r: number) => (f: Fixture) => f.round === r && !f.id.endsWith('-3rd');
const third = (f: Fixture) => f.id.endsWith('-3rd');
const ranks = (s: readonly Standing[]): Record<string, number> =>
  Object.fromEntries(s.map((x) => [x.entryId, x.rank]));

describe('singleElimination.standings', () => {
  it('lists nobody before any result', () => {
    expect(singleElimination.standings(init(8, false))).toEqual([]);
  });

  it('ranks quarter-final losers jointly 5 as soon as they are out', () => {
    const s = singleElimination.standings(play(init(8, false), round(1)));
    expect(ranks(s)).toEqual({ e5: 5, e6: 5, e7: 5, e8: 5 });
  });

  it('without third place: 1, 2, joint 3, joint 5', () => {
    const state = play(play(play(init(8, false), round(1)), round(2)), round(3));
    const s = singleElimination.standings(state);
    expect(s.map((x) => x.rank)).toEqual([1, 2, 3, 3, 5, 5, 5, 5]);
    expect(s[0]?.entryId).toBe('e1');
    expect(new Set(s.map((x) => x.entryId)).size).toBe(8);
  });

  it('with third place: semi-final losers wait for it, then rank 3 and 4', () => {
    let state = play(play(play(init(8, true), round(1)), round(2)), round(3));
    expect(singleElimination.standings(state).map((x) => x.rank)).toEqual([1, 2, 5, 5, 5, 5]);
    state = play(state, third);
    const s = singleElimination.standings(state);
    expect(s.map((x) => x.rank)).toEqual([1, 2, 3, 4, 5, 5, 5, 5]);
    expect(s.slice(0, 4).map((x) => x.entryId)).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  it('ranks first-round losers of a 16-draw 9 and second-round losers 5', () => {
    const state = play(play(init(16, false), round(1)), round(2));
    const s = singleElimination.standings(state);
    expect(s.map((x) => x.rank)).toEqual([5, 5, 5, 5, 9, 9, 9, 9, 9, 9, 9, 9]);
  });

  it('counts knockout matches and listed games; byes and walkovers add no games', () => {
    // 6 entries: e1 and e2 have byes, then win their semi-finals by walkover.
    let state = play(init(6, false), round(1));
    state = play(state, round(2), 'walkover');
    const s = singleElimination.standings(state);
    const loser = s.find((x) => x.rank === 3);
    expect(loser).toMatchObject({
      played: 2,
      won: 1,
      lost: 1,
      matchPoints: 0,
      gamesWon: 2,
      gamesLost: 1,
      pointsWon: 31,
      pointsLost: 23,
      decidedBy: null,
    });
    expect(loser).not.toHaveProperty('groupId');
    state = play(state, round(3));
    const winner = singleElimination.standings(state)[0];
    expect(winner).toEqual({
      entryId: 'e1',
      rank: 1,
      played: 2,
      won: 2,
      lost: 0,
      matchPoints: 0,
      gamesWon: 2,
      gamesLost: 1,
      pointsWon: 31,
      pointsLost: 23,
      decidedBy: null,
      provisional: false,
    });
  });

  it('3 entries with third place enabled: the lone semi-final loser is 3rd', () => {
    const state = play(play(init(3, true), round(1)), round(2));
    expect(singleElimination.standings(state).map((x) => [x.entryId, x.rank])).toEqual([
      ['e1', 1],
      ['e2', 2],
      ['e3', 3],
    ]);
  });

  const bo7 = ittf(4);
  const legacyBo7: MatchRules = { ...bo7, pointsPerGame: 21, servesPerTurn: 5 };
  it.each([
    [
      '11-point',
      [
        [11, 5],
        [9, 11],
        [11, 7],
        [11, 9],
      ],
      bo7,
      3,
      1,
      42,
    ],
    [
      '11-point',
      [
        [11, 5],
        [9, 11],
        [11, 7],
        [8, 6],
      ],
      bo7,
      2,
      1,
      39,
    ],
    [
      '21-point',
      [
        [21, 5],
        [19, 21],
        [21, 7],
        [11, 9],
      ],
      legacyBo7,
      2,
      1,
      72,
    ],
  ] as const)(
    'retired in %s games %j: the last game counts as won only when complete',
    (_name, games, rules, gamesWon, gamesLost, pointsWon) => {
      const state = init(2, false, rules);
      const outcome: MatchOutcome = { kind: 'retired', winner: 'A', games };
      const fixtureId = singleElimination.pendingFixtures(state)[0]?.id;
      if (fixtureId === undefined) throw new Error('no final');
      const res = singleElimination.applyResult(state, { fixtureId, outcome });
      if (!res.ok) throw new Error(res.error.code);
      const s = singleElimination.standings(res.value);
      expect(s[0]).toMatchObject({ entryId: 'e1', gamesWon, gamesLost, pointsWon });
      expect(s[1]).toMatchObject({ entryId: 'e2', gamesWon: gamesLost, gamesLost: gamesWon });
    },
  );
});
