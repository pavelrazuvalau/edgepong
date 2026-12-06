/**
 * Tournament vector runner (spec §4.6).
 *
 * `__vectors__/group-standings.json` is an array of
 * `{ name, gamesToWin, pointsPerGame?, entries, seed, results, expect: { standings } }`
 * (`pointsPerGame` defaults to 11; the stage's `rules` are the ITTF preset for those, `rulesOf`): one round-robin group
 * (`groupCount: 1`) of `entries` seeded in list order, initialized with `seededRandom(seed)`.
 * Each result names its pair `{ a, b, outcome }` with the outcome seen from `a` (side A = `a`);
 * the runner finds that pair's fixture and mirrors the outcome when the fixture lists `b` first.
 * `expect.standings` is compared with `toMatchObject` (same length, partial rows). Every vector
 * is projected twice and both runs must be identical (determinism, incl. lots).
 *
 * `__vectors__/knockout.json` is an array of
 * `{ name, thirdPlace, gamesToWin, pointsPerGame?, entries: [{ id, key? }], seed, results, expect }`
 * (`pointsPerGame` defaults to 11; `rules` as for group standings): one single-elimination
 * stage of `entries` seeded in list order (`key` = `separationKey`), drawn with
 * `seededRandom(seed)`. Each result `{ winner, outcome }` gives the outcome seen from the winner
 * (side A = winner) and is applied to the pending fixture holding `winner`, mirrored when the
 * winner is side B — so results do not depend on where the lot put anyone. `expect`:
 * `byes` (entries with a bye fixture, any order), `separated` (pairs in different halves),
 * `complete`, and `standings` (`toMatchObject`, same length, rows ordered by rank then entry id).
 * Every vector is projected twice and both runs must be identical.
 *
 * `__vectors__/j4.json` is an array of `{ name, plan, entries: [{ id, rating }], seed, results, expect }`:
 * `projectTournament(plan, seedByRating(entries), seed, …)` with a groups stage `grp` feeding a
 * knockout `ko`. A result is `{ a, b, outcome }` (a group match, outcome seen from `a`) or
 * `{ winner, outcome }` (the pending knockout fixture holding `winner`, outcome seen from the
 * winner); the runner turns each into a `GivenResult` against the projection so far — `at` is
 * the result's index in `results` (play order; these vectors hold no disqualification) — and
 * re-projects after every result. `expect.groups` gives each group's members in final standing
 * order (checked as a set before any result, as the order at the end); `expect.draw` gives the
 * knockout's first-round positions as slot ids (`null` = bye). After every prefix of results each
 * first-round side must show the real entry of its slot exactly when the slot's group is
 * complete (else `null`) and always carry the slot's `{ stageId, groupId, position }` as
 * `aSlot` / `bSlot`; a fixture must be `ready` exactly when both its groups are complete — so
 * the draw is the same before and after every group result. `expect.pending` (optional) pins a
 * stage's pending fixture ids after the first `after` results. `expect.complete` and
 * `expect.finalStandings` (`toMatchObject`, same length, rows ordered by rank then entry id)
 * are checked at the end. A vector whose `expect` is `{ error }` instead must be rejected with
 * exactly that error: by the projection without results, or by the result that fails.
 *
 * `__vectors__/withdrawals.json` (TR-10, derived walkovers) has the shape of `j4.json` plus
 * `withdrawn: [{ entryId, at, after }]` — the entry withdraws once `after` results are recorded:
 * every projection of at least that many results gets it in `ProjectionInput.withdrawn` — and
 * `expect.derived`: the ids of the fixtures marked `derived: true` at the end, sorted — each a
 * walkover. `results` leave out the fixtures the derivation decides; the checks are those of J4.
 */
import { describe, expect, it } from 'vitest';
import {
  scoringPresets,
  type GameScore,
  type GamesToWin,
  type MatchOutcome,
  type MatchRules,
  type PointsPerGame,
} from '../scoring/index.js';
import { seededRandom } from '../shared/random.js';
import { other } from '../shared/side.js';
import type { Fixture, Standing } from './format.js';
import type { GivenResult } from './pipeline/disqualifications.js';
import type { EntryId, StageId } from './ids.js';
import { projectTournament, type TournamentProjection } from './pipeline/project.js';
import type { TournamentPlan } from './pipeline/plan.js';
import type { Withdrawal } from './pipeline/withdrawals.js';
import { seedByRating } from './seeding/by-rating.js';
import { roundRobinGroups } from './formats/round-robin-groups/format.js';
import { singleElimination, type KnockoutState } from './formats/single-elimination/format.js';
import groupStandings from './__vectors__/group-standings.json' with { type: 'json' };
import knockout from './__vectors__/knockout.json' with { type: 'json' };
import j4 from './__vectors__/j4.json' with { type: 'json' };
import withdrawals from './__vectors__/withdrawals.json' with { type: 'json' };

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

/** The stage rules of a vector: the ITTF preset (11 or 21 points) for `gamesToWin`. */
function rulesOf(gamesToWin: GamesToWin, pointsPerGame: PointsPerGame = 11): MatchRules {
  const preset = scoringPresets.get(pointsPerGame === 11 ? 'ittf-11' : 'legacy-21');
  if (!preset.ok) throw new Error('scoring preset missing');
  return preset.value.rules(gamesToWin);
}

function mirror(outcome: MatchOutcome): MatchOutcome {
  if (outcome.kind === 'walkover') return { ...outcome, winner: other(outcome.winner) };
  const games = outcome.games.map(([a, b]): GameScore => [b, a]);
  return { ...outcome, winner: other(outcome.winner), games };
}

function project(v: Vector): readonly Standing[] {
  const config = roundRobinGroups.validateConfig({
    groupCount: 1,
    qualifiersPerGroup: 1,
    rules: rulesOf(v.gamesToWin, v.pointsPerGame),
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
  readonly gamesToWin: GamesToWin;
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
    { thirdPlace: v.thirdPlace, rules: rulesOf(v.gamesToWin, v.pointsPerGame) },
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

type PipelineResult =
  | { readonly a: string; readonly b: string; readonly outcome: MatchOutcome }
  | { readonly winner: string; readonly outcome: MatchOutcome };

interface PipelineError {
  readonly error: { readonly code: string; readonly details?: Readonly<Record<string, unknown>> };
}

interface PipelineVector {
  readonly name: string;
  readonly plan: TournamentPlan;
  readonly entries: readonly { readonly id: string; readonly rating: number }[];
  readonly seed: string;
  readonly withdrawn?: readonly (Withdrawal & { readonly after: number })[];
  readonly results: readonly PipelineResult[];
  readonly expect: PipelineExpect;
}

interface PipelineExpect {
  readonly groups: Readonly<Record<string, readonly string[]>>;
  readonly draw: readonly (string | null)[];
  readonly pending?: readonly {
    readonly after: number;
    readonly stageId: string;
    readonly fixtures: readonly string[];
  }[];
  readonly derived?: readonly string[];
  readonly complete: boolean;
  readonly finalStandings: readonly Readonly<Record<string, unknown>>[];
}

type PipelineInput = Pick<PipelineVector, 'plan' | 'entries' | 'seed' | 'withdrawn'>;

function tryPipeline(v: PipelineInput, results: readonly GivenResult[]) {
  const entries = seedByRating(
    v.entries.map((e) => ({ entryId: e.id as EntryId, rating: e.rating })),
    seededRandom(v.seed),
  );
  const { plan, seed, withdrawn } = v;
  return projectTournament({
    plan,
    entries,
    seed,
    results,
    ...(withdrawn === undefined
      ? {}
      : {
          withdrawn: withdrawn
            .filter((w) => w.after <= results.length)
            .map(({ entryId, at }) => ({ entryId, at })),
        }),
  });
}

function projectPipeline(v: PipelineInput, results: readonly GivenResult[]): TournamentProjection {
  const res = tryPipeline(v, results);
  if (!res.ok) throw new Error(`project: ${res.error.code} ${JSON.stringify(res.error.details)}`);
  return res.value;
}

const fixturesOf = (p: TournamentProjection, stageId: string): readonly Fixture[] =>
  p.stages.find((s) => s.stageId === stageId)?.fixtures ?? [];

function toGivenResult(p: TournamentProjection, r: PipelineResult, at: number): GivenResult {
  const [first, holds] =
    'winner' in r
      ? [r.winner, (f: Fixture) => f.status === 'ready' && (f.a === r.winner || f.b === r.winner)]
      : [r.a, (f: Fixture) => (f.a === r.a && f.b === r.b) || (f.a === r.b && f.b === r.a)];
  const fixture = p.stages.flatMap((s) => s.fixtures).find(holds);
  if (fixture === undefined) throw new Error(`no fixture for ${JSON.stringify(r)}`);
  const outcome = fixture.a === first ? r.outcome : mirror(r.outcome);
  return { fixtureId: fixture.id, outcome, at };
}

/** `slot:grp:<group>:<position>` → its group and the entry at that position of `expect.groups`. */
function slotOccupant(v: PipelineVector, slot: string): { group: string; entry: string } {
  const [, , group = '', position = ''] = slot.split(':');
  const entry = v.expect.groups[group]?.[Number(position) - 1];
  if (entry === undefined) throw new Error(`bad slot ${slot}`);
  return { group, entry };
}

/** The structured placeholder a fixture side shows for slot id `slot:<stage>:<group>:<position>`. */
function placeholder(slot: string | null) {
  if (slot === null) return undefined;
  const [, stageId, groupId, position] = slot.split(':');
  return { stageId, groupId, position: Number(position) };
}

/**
 * First-round sides, placeholders (`aSlot` / `bSlot`, set from the start) and status follow the
 * fixed slot draw at every step.
 */
function checkDraw(v: PipelineVector, p: TournamentProjection): void {
  const done = (group: string): boolean =>
    fixturesOf(p, 'grp')
      .filter((f) => f.groupId === group)
      .every((f) => f.status === 'done');
  const side = (slot: string | null): string | null => {
    if (slot === null) return null;
    const { group, entry } = slotOccupant(v, slot);
    return done(group) ? entry : null;
  };
  const filled = (slot: string | null): boolean => slot === null || side(slot) !== null;
  const firstRound = fixturesOf(p, 'ko').filter((f) => f.round === 1);
  expect(firstRound).toHaveLength(v.expect.draw.length / 2);
  firstRound.forEach((f, m) => {
    const [sa = null, sb = null] = v.expect.draw.slice(2 * m, 2 * m + 2);
    expect([f.a, f.b], f.id).toEqual([side(sa), side(sb)]);
    expect([f.aSlot, f.bSlot], `${f.id} placeholders`).toEqual([placeholder(sa), placeholder(sb)]);
    const isBye = sa === null || sb === null;
    const open = isBye ? 'bye' : 'ready';
    const status = filled(sa) && filled(sb) ? open : 'waiting';
    expect(f.status, f.id).toBe(f.outcome === undefined ? status : 'done');
  });
}

/** Applies the results one by one until the projection fails; that error must be `expected`. */
function checkRejected(v: Omit<PipelineVector, 'expect'>, expected: PipelineError['error']): void {
  const applied: GivenResult[] = [];
  let res = tryPipeline(v, applied);
  for (const r of v.results) {
    if (!res.ok) break;
    applied.push(toGivenResult(res.value, r, applied.length));
    res = tryPipeline(v, applied);
  }
  expect(res).toEqual({ ok: false, error: expected });
}

type RawPipelineVector = Omit<PipelineVector, 'expect'> & {
  readonly expect: PipelineExpect | PipelineError;
};

function runPipelineVector(raw: RawPipelineVector): void {
  if ('error' in raw.expect) {
    checkRejected(raw, raw.expect.error);
    return;
  }
  const v: PipelineVector = { ...raw, expect: raw.expect };
  const start = projectPipeline(v, []);
  for (const [group, members] of Object.entries(v.expect.groups)) {
    const inGroup = fixturesOf(start, 'grp').filter((f) => f.groupId === group);
    expect(new Set(inGroup.flatMap((f) => [f.a, f.b])), group).toEqual(new Set(members));
  }
  const applied: GivenResult[] = [];
  let p = start;
  checkDraw(v, p);
  for (const r of v.results) {
    applied.push(toGivenResult(p, r, applied.length));
    p = projectPipeline(v, applied);
    checkDraw(v, p);
    for (const c of (v.expect.pending ?? []).filter((x) => x.after === applied.length)) {
      const pending = p.stages.find((s) => s.stageId === c.stageId)?.pending ?? [];
      expect(
        pending.map((f) => f.id),
        `pending after ${c.after}`,
      ).toEqual(c.fixtures);
    }
  }
  expect(projectPipeline(v, applied)).toEqual(p);
  const grp = p.stages.find((s) => s.stageId === 'grp')?.standings ?? [];
  for (const [group, members] of Object.entries(v.expect.groups)) {
    expect(
      grp.filter((s) => s.groupId === group).map((s) => s.entryId),
      group,
    ).toEqual(members);
  }
  expect(p.complete).toBe(v.expect.complete);
  const final = [...p.finalStandings].sort(
    (x, y) => x.rank - y.rank || x.entryId.localeCompare(y.entryId),
  );
  expect(final).toHaveLength(v.expect.finalStandings.length);
  expect(final).toMatchObject(v.expect.finalStandings);
  const derived = p.stages.flatMap((s) => s.fixtures).filter((f) => f.derived === true);
  expect(derived.map((f) => f.id).sort()).toEqual(v.expect.derived ?? []);
  for (const f of derived) expect(f.outcome?.kind, f.id).toBe('walkover');
}

describe('pipeline', () => {
  for (const v of j4 as unknown as readonly RawPipelineVector[])
    it(v.name, () => runPipelineVector(v));
});

describe('withdrawals', () => {
  for (const v of withdrawals as unknown as readonly RawPipelineVector[]) {
    it(v.name, () => runPipelineVector(v));
  }
});
