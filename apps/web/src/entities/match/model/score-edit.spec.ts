import type { LiveMatchState } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import {
  foldMatch,
  scoringPresets,
  type GameScore,
  type MatchRules,
  type ScoreEvent,
} from '@edgepong/domain/scoring';
import { describe, expect, it } from 'vitest';
import { planScoreEdit } from './score-edit';

const rulesOf = (preset: 'ittf-11' | 'legacy-21', gamesToWin: 1 | 2 | 3 | 4): MatchRules => {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`no preset ${preset}`);
  return found.value.rules(gamesToWin);
};
const BO5 = rulesOf('ittf-11', 3);
const START: ScoreEvent = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } };
const points = (sides: readonly Side[]): ScoreEvent[] =>
  sides.map((side) => ({ type: 'point.won', side }));

/** The domain's fold of `events`; the scorer only ever edits a match in play. */
function live(rules: MatchRules, events: readonly ScoreEvent[]): LiveMatchState {
  const folded = foldMatch(rules, [START, ...events]);
  if (!folded.ok || folded.value.status !== 'in-progress') throw new Error('not in progress');
  return folded.value;
}

/** Applies a plan with the domain fold, failing on the first point after which a game ended early. */
function applyPlan(rules: MatchRules, before: readonly ScoreEvent[], plan: readonly Side[]) {
  const target = foldMatch(rules, [START, ...before, ...points(plan)]);
  if (!target.ok) throw new Error(`plan rejected: ${target.error.code}`);
  return target.value;
}

/** The completed games after each prefix of the plan: they may only grow when a target game is reached. */
function gamesAfterEachPoint(
  rules: MatchRules,
  before: readonly ScoreEvent[],
  plan: readonly Side[],
): (readonly GameScore[])[] {
  return plan.map((_, i) => applyPlan(rules, before, plan.slice(0, i + 1)).games);
}

const unwrap = <T, E>(r: { ok: true; value: T } | { ok: false; error: E }): T => {
  if (!r.ok) throw new Error(`expected ok, got ${String(r.error)}`);
  return r.value;
};

describe('planScoreEdit', () => {
  it('0:0 → current 5:3 gives 5 × A and 3 × B', () => {
    const plan = unwrap(planScoreEdit(live(BO5, []), { games: [], current: [5, 3] }));
    expect(plan).toHaveLength(8);
    expect(plan.filter((s) => s === 'A')).toHaveLength(5);
    expect(plan.filter((s) => s === 'B')).toHaveLength(3);
    const after = applyPlan(BO5, [], plan);
    expect(after.games).toEqual([]);
    expect(after.current).toEqual([5, 3]);
  });

  it('finished games 11:8, 9:11 + current 2:0 from a fresh match never ends a game early', () => {
    const target = { games: [[11, 8] as const, [9, 11] as const], current: [2, 0] as const };
    const plan = unwrap(planScoreEdit(live(BO5, []), target));
    const after = applyPlan(BO5, [], plan);
    expect(after.status).toBe('in-progress');
    expect(after.games).toEqual(target.games);
    expect(after.current).toEqual(target.current);
    // Every completed game, at every point of the plan, is one of the target games in order.
    for (const games of gamesAfterEachPoint(BO5, [], plan)) {
      expect(games).toEqual(target.games.slice(0, games.length));
    }
  });

  it('continues the game in play from its current score', () => {
    const before = points(['A', 'A', 'B']);
    const plan = unwrap(planScoreEdit(live(BO5, before), { games: [[11, 9]], current: [1, 1] }));
    const after = applyPlan(BO5, before, plan);
    expect(after.games).toEqual([[11, 9]]);
    expect(after.current).toEqual([1, 1]);
  });

  it('planScoreEdit handles deuce runs', () => {
    const plan = unwrap(planScoreEdit(live(BO5, []), { games: [[13, 11]], current: [0, 0] }));
    expect(plan.at(-1)).toBe('A');
    for (const games of gamesAfterEachPoint(BO5, [], plan.slice(0, -1))) {
      expect(games).toEqual([]);
    }
    expect(applyPlan(BO5, [], plan).games).toEqual([[13, 11]]);
  });

  it('handles a 21-point deuce run (23 : 21) and a two-digit current score', () => {
    const rules = rulesOf('legacy-21', 2);
    const target = { games: [[21, 23] as const], current: [15, 12] as const };
    const plan = unwrap(planScoreEdit(live(rules, []), target));
    for (const games of gamesAfterEachPoint(rules, [], plan)) {
      expect(games).toEqual(target.games.slice(0, games.length));
    }
    const after = applyPlan(rules, [], plan);
    expect(after.games).toEqual(target.games);
    expect(after.current).toEqual(target.current);
  });

  it('gives nothing to append when the target is the current score', () => {
    const before = points(['B']);
    expect(planScoreEdit(live(BO5, before), { games: [], current: [0, 1] })).toEqual({
      ok: true,
      value: [],
    });
  });

  it('planScoreEdit rejects a lower target', () => {
    const state = live(BO5, points(['A', 'A', 'B']));
    expect(planScoreEdit(state, { games: [], current: [1, 1] })).toEqual({
      ok: false,
      error: 'lower-than-current',
    });
    expect(planScoreEdit(state, { games: [[11, 0]], current: [0, 0] })).toEqual({
      ok: false,
      error: 'lower-than-current',
    });
  });

  it('rejects changing a finished game', () => {
    const state = live(BO5, points(Array<Side>(11).fill('A')));
    expect(state.games).toEqual([[11, 0]]);
    expect(planScoreEdit(state, { games: [[11, 2]], current: [0, 0] })).toEqual({
      ok: false,
      error: 'finished-game-changed',
    });
    expect(planScoreEdit(state, { games: [], current: [3, 0] })).toEqual({
      ok: false,
      error: 'finished-game-changed',
    });
  });

  it('rejects an impossible game', () => {
    const state = live(BO5, []);
    // 11:10 is not a finished game (a deuce game needs a two-point lead).
    expect(planScoreEdit(state, { games: [[11, 10]], current: [0, 0] })).toEqual({
      ok: false,
      error: 'invalid-game',
    });
    // A current game that is already won belongs in the finished games.
    expect(planScoreEdit(state, { games: [], current: [11, 5] })).toEqual({
      ok: false,
      error: 'invalid-game',
    });
    // A current score no game can reach (13:10).
    expect(planScoreEdit(state, { games: [], current: [13, 10] })).toEqual({
      ok: false,
      error: 'invalid-game',
    });
  });

  it('planScoreEdit tells a target that decides the match apart (decides-match)', () => {
    const state = live(rulesOf('ittf-11', 2), []);
    const decided = [[11, 3] as const, [11, 4] as const];
    expect(planScoreEdit(state, { games: decided, current: [0, 0] })).toEqual({
      ok: false,
      error: 'decides-match',
    });
    // A game in play after the decider is the same mistake.
    expect(planScoreEdit(state, { games: decided, current: [3, 0] })).toEqual({
      ok: false,
      error: 'decides-match',
    });
    // An illegal game is still invalid-game, not decides-match.
    expect(
      planScoreEdit(state, {
        games: [
          [11, 3],
          [11, 10],
        ],
        current: [0, 0],
      }),
    ).toEqual({
      ok: false,
      error: 'invalid-game',
    });
  });
});
