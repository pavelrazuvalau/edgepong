/**
 * Tournament vector runner (spec §4.6).
 *
 * `__vectors__/group-standings.json` is an array of
 * `{ name, gamesToWin, pointsPerGame?, entries, seed, results, expect: { standings } }`
 * (`pointsPerGame` defaults to 11): one round-robin group
 * (`groupCount: 1`) of `entries` seeded in list order, initialized with `seededRandom(seed)`.
 * Each result names its pair `{ a, b, outcome }` with the outcome seen from `a` (side A = `a`);
 * the runner finds that pair's fixture and mirrors the outcome when the fixture lists `b` first.
 * `expect.standings` is compared with `toMatchObject` (same length, partial rows). Every vector
 * is projected twice and both runs must be identical (determinism, incl. lots).
 *
 * `__vectors__/knockout.json` is an array of
 * `{ name, thirdPlace, pointsPerGame?, entries: [{ id, key? }], seed, results, expect }` (`pointsPerGame`
 * defaults to 11): one single-elimination
 * stage of `entries` seeded in list order (`key` = `separationKey`), drawn with
 * `seededRandom(seed)`. Each result `{ winner, outcome }` gives the outcome seen from the winner
 * (side A = winner) and is applied to the pending fixture holding `winner`, mirrored when the
 * winner is side B — so results do not depend on where the lot put anyone. `expect`:
 * `byes` (entries with a bye fixture, any order), `separated` (pairs in different halves),
 * `complete`, and `standings` (`toMatchObject`, same length, rows ordered by rank then entry id).
 * Every vector is projected twice and both runs must be identical.
 */
import { describe, expect, it } from 'vitest';
import type { GameScore, GamesToWin, MatchOutcome, PointsPerGame } from '../scoring/index.js';
import { seededRandom } from '../shared/random.js';
import { other } from '../shared/side.js';
import type { Standing } from './format.js';
import type { EntryId, StageId } from './ids.js';
import { roundRobinGroups } from './formats/round-robin-groups/format.js';
import { singleElimination, type KnockoutState } from './formats/single-elimination/format.js';
import groupStandings from './__vectors__/group-standings.json' with { type: 'json' };
import knockout from './__vectors__/knockout.json' with { type: 'json' };

interface VectorResult {
  readonly a: string;
  readonly b: string;
  readonly outcome: MatchOutcome;
}

interface Vector {
  readonly name: string;
  readonly gamesToWin: GamesToWin;
  readonly pointsPerGame?: PointsPerGame;
  readonly entries: readonly string[];
  readonly seed: string;
  readonly results: readonly VectorResult[];
  readonly expect: { readonly standings: readonly Readonly<Record<string, unknown>>[] };
}

const files: Readonly<Record<string, readonly Vector[]>> = {
  'group-standings': groupStandings as unknown as readonly Vector[],
};

function mirror(outcome: MatchOutcome): MatchOutcome {
  if (outcome.kind === 'walkover') return { ...outcome, winner: other(outcome.winner) };
  const games = outcome.games.map(([a, b]): GameScore => [b, a]);
  return { ...outcome, winner: other(outcome.winner), games };
}

function project(v: Vector): readonly Standing[] {
  const config = roundRobinGroups.validateConfig({
    groupCount: 1,
    qualifiersPerGroup: 1,
    gamesToWin: v.gamesToWin,
    pointsPerGame: v.pointsPerGame ?? 11,
  });
  if (!config.ok) throw new Error(`config: ${config.error.code}`);
  const entries = v.entries.map((id, i) => ({ entryId: id as EntryId, seed: i + 1 }));
  const init = roundRobinGroups.initialize(
    'st' as StageId,
    entries,
    config.value,
    seededRandom(v.seed),
  );
  if (!init.ok) throw new Error(`init: ${init.error.code}`);
  let state = init.value;
  for (const r of v.results) {
    const fixture = roundRobinGroups
      .fixtures(state)
      .find((f) => (f.a === r.a && f.b === r.b) || (f.a === r.b && f.b === r.a));
    if (fixture === undefined) throw new Error(`no fixture ${r.a}-${r.b}`);
    const outcome = fixture.a === r.a ? r.outcome : mirror(r.outcome);
    const applied = roundRobinGroups.applyResult(state, { fixtureId: fixture.id, outcome });
    if (!applied.ok) throw new Error(`apply ${r.a}-${r.b}: ${applied.error.code}`);
    state = applied.value;
  }
  return roundRobinGroups.standings(state);
}

for (const [file, vectors] of Object.entries(files)) {
  describe(file, () => {
    for (const v of vectors) {
      it(v.name, () => {
        const standings = project(v);
        expect(project(v)).toEqual(standings);
        expect(standings).toMatchObject(v.expect.standings);
      });
    }
  });
}

interface KnockoutVector {
  readonly name: string;
  readonly thirdPlace: boolean;
  readonly pointsPerGame?: PointsPerGame;
  readonly entries: readonly { readonly id: string; readonly key?: string }[];
  readonly seed: string;
  readonly results: readonly { readonly winner: string; readonly outcome: MatchOutcome }[];
  readonly expect: {
    readonly byes?: readonly string[];
    readonly separated?: readonly (readonly [string, string])[];
    readonly complete: boolean;
    readonly standings: readonly Readonly<Record<string, unknown>>[];
  };
}

function projectKnockout(v: KnockoutVector): KnockoutState {
  const entries = v.entries.map((e, i) => ({
    entryId: e.id as EntryId,
    seed: i + 1,
    ...(e.key === undefined ? {} : { separationKey: e.key }),
  }));
  const init = singleElimination.initialize(
    'ko' as StageId,
    entries,
    { thirdPlace: v.thirdPlace, pointsPerGame: v.pointsPerGame ?? 11 },
    seededRandom(v.seed),
  );
  if (!init.ok) throw new Error(`init: ${init.error.code}`);
  let state = init.value;
  for (const r of v.results) {
    const fixture = singleElimination
      .pendingFixtures(state)
      .find((f) => f.a === r.winner || f.b === r.winner);
    if (fixture === undefined) throw new Error(`no pending fixture for ${r.winner}`);
    const outcome = fixture.a === r.winner ? r.outcome : mirror(r.outcome);
    const applied = singleElimination.applyResult(state, { fixtureId: fixture.id, outcome });
    if (!applied.ok) throw new Error(`apply ${r.winner}: ${applied.error.code}`);
    state = applied.value;
  }
  return state;
}

function half(state: KnockoutState, id: string): number {
  const index = state.draw.indexOf(id as EntryId);
  expect(index, `entry ${id} in the draw`).toBeGreaterThanOrEqual(0);
  return index < state.draw.length / 2 ? 0 : 1;
}

describe('knockout', () => {
  for (const v of knockout as unknown as readonly KnockoutVector[]) {
    it(v.name, () => {
      const state = projectKnockout(v);
      expect(projectKnockout(v)).toEqual(state);
      const byes = singleElimination
        .fixtures(state)
        .filter((f) => f.status === 'bye')
        .map((f) => f.a ?? f.b);
      if (v.expect.byes !== undefined) expect(byes.sort()).toEqual([...v.expect.byes].sort());
      for (const [x, y] of v.expect.separated ?? []) {
        expect(half(state, x), `${x} / ${y}`).not.toBe(half(state, y));
      }
      expect(singleElimination.isComplete(state)).toBe(v.expect.complete);
      const standings = [...singleElimination.standings(state)].sort(
        (x, y) => x.rank - y.rank || x.entryId.localeCompare(y.entryId),
      );
      expect(standings).toHaveLength(v.expect.standings.length);
      expect(standings).toMatchObject(v.expect.standings);
    });
  }
});
