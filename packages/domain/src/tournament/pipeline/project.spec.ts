import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchOutcome, MatchRules } from '../../scoring/index.js';
import { deriveRandom } from '../../shared/random.js';
import type { Fixture, SeededEntry } from '../format.js';
import type { GivenResult } from './disqualifications.js';
import type { EntryId, FixtureId, StageId } from '../ids.js';
import { roundRobinGroups } from '../formats/round-robin-groups/format.js';
import type { RoundRobinConfig } from '../formats/round-robin-groups/config.js';
import type { StagePlan, TournamentPlan } from './plan.js';
import { projectTournament, type TournamentProjection } from './project.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const winA: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 5]] };
const entries = (n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `e${i + 1}` as EntryId, seed: i + 1 }));
const result = (fixtureId: string, outcome: MatchOutcome = winA): GivenResult => ({
  fixtureId: fixtureId as FixtureId,
  outcome,
  at: 0,
});

const groups = (stageId: string, config: Partial<RoundRobinConfig>, count?: number): StagePlan => ({
  stageId: stageId as StageId,
  formatId: 'round-robin-groups',
  config: { qualifiersPerGroup: 1, rules: ittf(1), ...config },
  ...(count === undefined ? {} : { advance: { kind: 'top-per-group', count } }),
});
const knockout = (stageId: string): StagePlan => ({
  stageId: stageId as StageId,
  formatId: 'single-elimination',
  config: { thirdPlace: false, rules: ittf(1) },
});

/** 8 entries, 2 groups of 4 (g1 e1 e4 e5 e8, g2 e2 e3 e6 e7), top 2 → 4-draw without byes. */
const plan8: TournamentPlan = {
  stages: [groups('grp', { groupCount: 2, qualifiersPerGroup: 2 }, 2), knockout('ko')],
};
/** 6 entries, 3 groups of 2 (g1 e1 e6, g2 e2 e5, g3 e3 e4), winners → 4-draw, bye for g1's winner. */
const plan6: TournamentPlan = {
  stages: [groups('grp', { groupCount: 3 }, 1), knockout('ko')],
};

function project(
  plan: TournamentPlan,
  n: number,
  results: readonly GivenResult[],
  seed = 'seed',
): TournamentProjection {
  const res = projectTournament({ plan, entries: entries(n), seed, results });
  if (!res.ok) throw new Error(`project: ${res.error.code} ${JSON.stringify(res.error.details)}`);
  return res.value;
}

const stage = (p: TournamentProjection, stageId: string) => {
  const found = p.stages.find((s) => s.stageId === stageId);
  if (found === undefined) throw new Error(`no stage ${stageId}`);
  return found;
};
const fixture = (p: TournamentProjection, id: string): Fixture => {
  const found = p.stages.flatMap((s) => s.fixtures).find((f) => f.id === id);
  if (found === undefined) throw new Error(`no fixture ${id}`);
  return found;
};
const sides = (f: Fixture) => ({ a: f.a, b: f.b, status: f.status });

/** All results of a group stage's group, side A (the better group position) winning. */
function groupResults(plan: TournamentPlan, n: number, stageId: string, groupId: string) {
  return stage(project(plan, n, []), stageId)
    .fixtures.filter((f) => f.groupId === groupId)
    .map((f) => result(f.id));
}

describe('projectTournament: validation and routing', () => {
  it('returns PLAN_INVALID from plan validation', () => {
    const res = projectTournament({
      plan: { stages: [] },
      entries: entries(4),
      seed: 's',
      results: [],
    });
    expect(res).toEqual({
      ok: false,
      error: { code: 'PLAN_INVALID', details: { reason: 'empty' } },
    });
  });

  it("passes a format's initialize error through", () => {
    const res = projectTournament({ plan: plan8, entries: entries(3), seed: 's', results: [] });
    expect(res.ok === false && res.error.code).toBe('ENTRIES_INVALID');
  });

  it.each([0, 1])('rejects %i entries in a groupSize round robin with ENTRIES_INVALID', (n) => {
    const plan: TournamentPlan = { stages: [groups('grp', { groupSize: 4 })] };
    expect(projectTournament({ plan, entries: entries(n), seed: 's', results: [] })).toEqual({
      ok: false,
      error: {
        code: 'ENTRIES_INVALID',
        details: {
          reason: 'too-few',
          entries: n,
          groupCount: n === 0 ? 0 : 1,
          stageId: 'grp',
        },
      },
    });
  });

  it('rejects a result for no known stage with UNKNOWN_FIXTURE', () => {
    expect(
      projectTournament({
        plan: plan8,
        entries: entries(8),
        seed: 's',
        results: [result('nope-r1-m1')],
      }),
    ).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_FIXTURE', details: { fixtureId: 'nope-r1-m1' } },
    });
  });

  it("passes the stage format's UNKNOWN_FIXTURE through", () => {
    expect(
      projectTournament({
        plan: plan8,
        entries: entries(8),
        seed: 's',
        results: [result('ko-r9-m1')],
      }),
    ).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_FIXTURE', details: { fixtureId: 'ko-r9-m1' } },
    });
  });

  it('rejects a duplicate group result with DUPLICATE_RESULT', () => {
    const r = result('grp-g1-r1-m1');
    expect(
      projectTournament({ plan: plan8, entries: entries(8), seed: 's', results: [r, r] }),
    ).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_RESULT', details: { fixtureId: 'grp-g1-r1-m1' } },
    });
  });

  it("passes a format's RESULT_INVALID through", () => {
    const bad: MatchOutcome = { kind: 'played', winner: 'A', games: [[5, 11]] };
    expect(
      projectTournament({
        plan: plan8,
        entries: entries(8),
        seed: 's',
        results: [result('grp-g1-r1-m1', bad)],
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'RESULT_INVALID',
        details: { fixtureId: 'grp-g1-r1-m1', game: 0, problem: 'winner-mismatch' },
      },
    });
  });

  it('rejects advance.count other than qualifiersPerGroup with PLAN_INVALID advance-count', () => {
    const plan = (qualifiersPerGroup: number, count: number): TournamentPlan => ({
      stages: [groups('grp', { groupCount: 2, qualifiersPerGroup }, count), knockout('ko')],
    });
    expect(
      projectTournament({ plan: plan(1, 2), entries: entries(8), seed: 's', results: [] }),
    ).toEqual({
      ok: false,
      error: { code: 'PLAN_INVALID', details: { stageId: 'grp', reason: 'advance-count' } },
    });
    expect(
      projectTournament({ plan: plan(2, 2), entries: entries(8), seed: 's', results: [] }).ok,
    ).toBe(true);
  });

  it('rejects qualifiers not below the smallest group with CONFIG_INVALID from initialize, naming the stage', () => {
    // 7 entries in 2 groups: g1 = e1 e4 e5 (3), g2 = e2 e3 e6 e7 (4).
    const plan: TournamentPlan = {
      stages: [groups('grp', { groupCount: 2, qualifiersPerGroup: 3 }, 3), knockout('ko')],
    };
    expect(projectTournament({ plan, entries: entries(7), seed: 's', results: [] })).toEqual({
      ok: false,
      error: {
        code: 'CONFIG_INVALID',
        details: { field: 'qualifiersPerGroup', smallestGroup: 3, stageId: 'grp' },
      },
    });
  });

  it('names the stage on a round robin whose qualifiersPerGroup fills its smallest group', () => {
    const plan: TournamentPlan = {
      stages: [groups('grp', { groupSize: 2, qualifiersPerGroup: 2 })],
    };
    const res = projectTournament({ plan, entries: entries(4), seed: 's', results: [] });
    expect(res).toEqual({
      ok: false,
      error: {
        code: 'CONFIG_INVALID',
        details: { field: 'qualifiersPerGroup', smallestGroup: 2, stageId: 'grp' },
      },
    });
  });

  it('routes a result by its stage id prefix; prefix-ambiguous stage ids are PLAN_INVALID', () => {
    const plan = (koId: string): TournamentPlan => ({
      stages: [groups('grp', { groupCount: 3 }, 1), knockout(koId)],
    });
    expect(
      projectTournament({ plan: plan('grp-ko'), entries: entries(6), seed: 's', results: [] }),
    ).toEqual({
      ok: false,
      error: {
        code: 'PLAN_INVALID',
        details: { stageId: 'grp-ko', reason: 'stage-id', conflictsWith: 'grp' },
      },
    });
    const all = ['g1', 'g2', 'g3'].flatMap((g) => groupResults(plan('grpko'), 6, 'grp', g));
    const p = project(plan('grpko'), 6, [...all, result('grpko-r1-m2')]);
    expect(fixture(p, 'grpko-r1-m2').status).toBe('done');
  });
});

describe('projectTournament: draw notes', () => {
  it("exposes a draw stage's notes; a stage without a draw has none", () => {
    const p = project(plan8, 8, []);
    expect(stage(p, 'ko').drawNotes).toEqual({ relaxed: [] });
    expect('drawNotes' in stage(p, 'grp')).toBe(false);
  });

  it('reports a relaxed level of the knockout draw', () => {
    const keyed = entries(4).map((e, i) => (i < 3 ? { ...e, separationKey: 'k' } : e));
    const res = projectTournament({
      plan: { stages: [knockout('ko')] },
      entries: keyed,
      seed: 's',
      results: [],
    });
    expect(res.ok && stage(res.value, 'ko').drawNotes).toEqual({
      relaxed: [{ kind: 'firstRound', level: 2, reason: 'impossible' }],
    });
  });
});

describe('projectTournament: slots', () => {
  it('starts with every knockout side unresolved and nothing pending downstream', () => {
    const p = project(plan8, 8, []);
    const ko = stage(p, 'ko');
    expect(ko.formatId).toBe('single-elimination');
    expect(ko.fixtures.map(sides)).toEqual([
      { a: null, b: null, status: 'waiting' },
      { a: null, b: null, status: 'waiting' },
      { a: null, b: null, status: 'waiting' },
    ]);
    expect(ko.pending).toEqual([]);
    expect(ko.standings).toEqual([]);
    expect(ko.complete).toBe(false);
    expect(stage(p, 'grp').pending).toHaveLength(12);
    expect(p.complete).toBe(false);
    expect(p.finalStandings).toEqual([]);
  });

  it('fills the slots of a group as soon as that group is complete', () => {
    const p = project(plan8, 8, groupResults(plan8, 8, 'grp', 'g1'));
    // Draw: g1:1 | g2:2 ‖ g1:2 | g2:1 (seeds 1 and 2 at the ends, runners-up separated).
    expect(fixture(p, 'ko-r1-m1')).toMatchObject({ a: 'e1', b: null, status: 'waiting' });
    expect(fixture(p, 'ko-r1-m2')).toMatchObject({ a: 'e4', b: null, status: 'waiting' });
    expect(stage(p, 'ko').pending).toEqual([]);
  });

  it('makes a knockout fixture ready when both feeding groups are complete', () => {
    const g1 = groupResults(plan8, 8, 'grp', 'g1');
    const g2 = groupResults(plan8, 8, 'grp', 'g2');
    const p = project(plan8, 8, [...g1, ...g2]);
    expect(fixture(p, 'ko-r1-m1')).toMatchObject({ a: 'e1', b: 'e3', status: 'ready' });
    expect(fixture(p, 'ko-r1-m2')).toMatchObject({ a: 'e4', b: 'e2', status: 'ready' });
    expect(stage(p, 'ko').pending.map((f) => f.id)).toEqual(['ko-r1-m1', 'ko-r1-m2']);
    expect(stage(p, 'grp').complete).toBe(true);
  });

  it('labels slot-fed sides with their source group position, before and after they fill', () => {
    const src = (groupId: string, position: number) => ({ stageId: 'grp', groupId, position });
    const placeholders = (p: TournamentProjection, id: string) => {
      const f = fixture(p, id);
      return { a: f.a, aSlot: f.aSlot, b: f.b, bSlot: f.bSlot };
    };
    const before = project(plan8, 8, []);
    expect(placeholders(before, 'ko-r1-m1')).toEqual({
      a: null,
      aSlot: src('g1', 1),
      b: null,
      bSlot: src('g2', 2),
    });
    expect(placeholders(before, 'ko-r1-m2')).toEqual({
      a: null,
      aSlot: src('g1', 2),
      b: null,
      bSlot: src('g2', 1),
    });
    expect(fixture(before, 'ko-r2-m1')).not.toHaveProperty('aSlot');
    expect(fixture(before, 'ko-r2-m1')).not.toHaveProperty('bSlot');
    expect(stage(before, 'grp').fixtures.some((f) => 'aSlot' in f || 'bSlot' in f)).toBe(false);
    const g1 = groupResults(plan8, 8, 'grp', 'g1');
    const g2 = groupResults(plan8, 8, 'grp', 'g2');
    const after = project(plan8, 8, [...g1, ...g2, result('ko-r1-m1')]);
    expect(placeholders(after, 'ko-r1-m1')).toEqual({
      a: 'e1',
      aSlot: src('g1', 1),
      b: 'e3',
      bSlot: src('g2', 2),
    });
    // The final's side A is the slot entry that won ko-r1-m1; side B is still unknown.
    expect(placeholders(after, 'ko-r2-m1')).toEqual({
      a: 'e1',
      aSlot: src('g1', 1),
      b: null,
      bSlot: undefined,
    });
    expect(fixture(after, 'ko-r2-m1')).not.toHaveProperty('bSlot');
  });

  it('rejects a knockout result before its groups are complete with FIXTURE_NOT_READY', () => {
    const g1 = groupResults(plan8, 8, 'grp', 'g1');
    expect(
      projectTournament({
        plan: plan8,
        entries: entries(8),
        seed: 's',
        results: [...g1, result('ko-r1-m1')],
      }),
    ).toEqual({
      ok: false,
      error: { code: 'FIXTURE_NOT_READY', details: { fixtureId: 'ko-r1-m1', status: 'waiting' } },
    });
  });

  it('holds a bye until its group is complete', () => {
    const before = project(plan6, 6, groupResults(plan6, 6, 'grp', 'g2'));
    expect(sides(fixture(before, 'ko-r1-m1'))).toEqual({ a: null, b: null, status: 'waiting' });
    const after = project(plan6, 6, groupResults(plan6, 6, 'grp', 'g1'));
    expect(sides(fixture(after, 'ko-r1-m1'))).toEqual({ a: 'e1', b: null, status: 'bye' });
  });

  it('keeps a fixture the format sees as ready waiting while one slot is unresolved', () => {
    // g2 and g3 complete, their semi-final played: the format pairs slot g1:1 (bye) with the
    // winner, but g1 is not complete.
    const g23 = ['g2', 'g3'].flatMap((g) => groupResults(plan6, 6, 'grp', g));
    expect(fixture(project(plan6, 6, g23), 'ko-r1-m2')).toMatchObject({
      a: 'e3',
      b: 'e2',
      status: 'ready',
    });
    const semi = result('ko-r1-m2');
    const p = project(plan6, 6, [...g23, semi]);
    const final = fixture(p, 'ko-r2-m1');
    expect(sides(final)).toEqual({ a: null, b: final.b, status: 'waiting' });
    expect(final.b).not.toBeNull();
    expect(stage(p, 'ko').pending).toEqual([]);
    expect(
      projectTournament({
        plan: plan6,
        entries: entries(6),
        seed: 's',
        results: [...g23, semi, result('ko-r2-m1')],
      }),
    ).toEqual({
      ok: false,
      error: { code: 'FIXTURE_NOT_READY', details: { fixtureId: 'ko-r2-m1', status: 'waiting' } },
    });
  });
});

describe('projectTournament: standings and completion', () => {
  const all8 = (): GivenResult[] => [
    ...groupResults(plan8, 8, 'grp', 'g1'),
    ...groupResults(plan8, 8, 'grp', 'g2'),
    result('ko-r1-m1'),
    result('ko-r1-m2', { kind: 'walkover', winner: 'B' }),
    result('ko-r2-m1'),
  ];

  it('ranks knockout entries first, then non-advancing group entries by group position', () => {
    const p = project(plan8, 8, all8());
    expect(p.complete).toBe(true);
    expect(stage(p, 'ko').standings.map((s) => [s.entryId, s.rank])).toEqual([
      ['e1', 1],
      ['e2', 2],
      ['e3', 3],
      ['e4', 3],
    ]);
    expect(p.finalStandings.map((s) => [s.entryId, s.rank, s.groupId])).toEqual([
      ['e1', 1, undefined],
      ['e2', 2, undefined],
      ['e3', 3, undefined],
      ['e4', 3, undefined],
      ['e5', 5, 'g1'],
      ['e6', 5, 'g2'],
      ['e8', 7, 'g1'],
      ['e7', 7, 'g2'],
    ]);
    // Group rows keep their group stats.
    expect(p.finalStandings[4]).toMatchObject({ played: 3, won: 1, lost: 2, matchPoints: 4 });
  });

  it('lists non-advancing entries only of complete groups, with ranks fixed by position', () => {
    const p = project(plan8, 8, groupResults(plan8, 8, 'grp', 'g2'));
    expect(p.finalStandings.map((s) => [s.entryId, s.rank])).toEqual([
      ['e6', 5],
      ['e7', 7],
    ]);
  });

  it('draws each stage from its own stream <stageId>/draw', () => {
    const cfg = roundRobinGroups.validateConfig({
      groupCount: 2,
      qualifiersPerGroup: 2,
      rules: ittf(1),
    });
    if (!cfg.ok) throw new Error('config');
    const init = roundRobinGroups.initialize(
      'grp' as StageId,
      entries(8),
      cfg.value,
      deriveRandom('seed', 'grp/draw'),
    );
    if (!init.ok) throw new Error('init');
    // Before any result the group order is pure lot, so it exposes the stream.
    expect(stage(project(plan8, 8, []), 'grp').standings).toEqual(
      roundRobinGroups.standings(init.value).map((s) => ({ ...s, disqualified: false })),
    );
  });

  it('is deterministic', () => {
    expect(project(plan8, 8, all8())).toEqual(project(plan8, 8, all8()));
  });
});

describe('projectTournament: three stages', () => {
  // grp: 2 groups of 4, top 2 → fin: one group of 4 slots, top 2 → ko: a final.
  const plan: TournamentPlan = {
    stages: [
      groups('grp', { groupCount: 2, qualifiersPerGroup: 2 }, 2),
      groups('fin', { groupCount: 1, qualifiersPerGroup: 2 }, 2),
      knockout('ko'),
    ],
  };
  const first = (): GivenResult[] => [
    ...groupResults(plan, 8, 'grp', 'g1'),
    ...groupResults(plan, 8, 'grp', 'g2'),
  ];

  it('chains slots: a middle stage shows real entries once the first stage resolves', () => {
    expect(stage(project(plan, 8, []), 'fin').fixtures.every((f) => f.a === null)).toBe(true);
    expect(stage(project(plan, 8, []), 'fin').standings).toEqual([]);
    const fin = stage(project(plan, 8, first()), 'fin');
    // fin group positions: slots g1:1 (e1), g2:1 (e2), g1:2 (e4), g2:2 (e3).
    expect(new Set(fin.fixtures.flatMap((f) => [f.a, f.b]))).toEqual(
      new Set(['e1', 'e2', 'e3', 'e4']),
    );
    expect(fin.pending).toHaveLength(6);
    expect(fin.standings.map((s) => s.entryId).sort()).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  it('resolves the last stage through every earlier stage and ranks all non-advancers', () => {
    const finResults = groupResults(plan, 8, 'fin', 'g1');
    const p = project(plan, 8, [...first(), ...finResults, result('ko-r1-m1')]);
    expect(p.complete).toBe(true);
    expect(fixture(p, 'ko-r1-m1')).toMatchObject({ a: 'e1', b: 'e2', status: 'done' });
    expect(p.finalStandings.map((s) => [s.entryId, s.rank])).toEqual([
      ['e1', 1],
      ['e2', 2],
      ['e4', 3],
      ['e3', 4],
      ['e5', 5],
      ['e6', 5],
      ['e8', 7],
      ['e7', 7],
    ]);
  });
});
