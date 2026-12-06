/**
 * Derived walkovers for withdrawn entries (TR-10; spec 2026-12-05 §5.4), through
 * `projectTournament`.
 */
import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchOutcome, MatchRules } from '../../scoring/index.js';
import type { Fixture, SeededEntry } from '../format.js';
import type { GivenResult } from './disqualifications.js';
import type { EntryId, FixtureId, StageId } from '../ids.js';
import type { StagePlan, TournamentPlan } from './plan.js';
import {
  initializeRuns,
  projectTournament,
  type ProjectionInput,
  type TournamentProjection,
} from './project.js';
import { validatePlan } from './plan.js';
import { deriveWithdrawals, withdrawalRules, type Withdrawal } from './withdrawals.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const winA: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 5]] };
const winB: MatchOutcome = { kind: 'played', winner: 'B', games: [[5, 11]] };
const result = (fixtureId: string, outcome: MatchOutcome = winA): GivenResult => ({
  fixtureId: fixtureId as FixtureId,
  outcome,
  at: 0,
});
const entries = (prefix: string, n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `${prefix}${i + 1}` as EntryId, seed: i + 1 }));
const out = (entryId: string, at: number): Withdrawal => ({ entryId: entryId as EntryId, at });

const groupStage = (groupCount: number, count?: number): StagePlan => ({
  stageId: 'grp' as StageId,
  formatId: 'round-robin-groups',
  config: { groupCount, qualifiersPerGroup: count ?? 1, rules: ittf(1) },
  ...(count === undefined ? {} : { advance: { kind: 'top-per-group', count } }),
});
const knockoutStage: StagePlan = {
  stageId: 'ko' as StageId,
  formatId: 'single-elimination',
  config: { thirdPlace: false, rules: ittf(1) },
};

/** One group of 4: r1 p1–p4, p2–p3; r2 p2–p4, p1–p3; r3 p3–p4, p1–p2. */
const group4: Omit<ProjectionInput, 'results'> = {
  plan: { stages: [groupStage(1)] },
  entries: entries('p', 4),
  seed: 's',
};
/** 8 entries, 2 groups of 4 (g1 e1 e4 e5 e8, g2 e2 e3 e6 e7), top 2 → 4-draw (g1:1 v g2:2, g1:2 v g2:1). */
const plan8: TournamentPlan = { stages: [groupStage(2, 2), knockoutStage] };
const base8: Omit<ProjectionInput, 'results'> = {
  plan: plan8,
  entries: entries('e', 8),
  seed: 's',
};
/** 4 entries straight into a knockout drawn with seed `s`: ko-r1-m1 p1 v p3, ko-r1-m2 p4 v p2. */
const ko4: Omit<ProjectionInput, 'results'> = {
  plan: { stages: [knockoutStage] },
  entries: entries('p', 4),
  seed: 's',
};

function project(input: ProjectionInput): TournamentProjection {
  const res = projectTournament(input);
  if (!res.ok) throw new Error(`project: ${res.error.code} ${JSON.stringify(res.error.details)}`);
  return res.value;
}

const allFixtures = (p: TournamentProjection): readonly Fixture[] =>
  p.stages.flatMap((s) => s.fixtures);
const fixture = (p: TournamentProjection, id: string): Fixture => {
  const found = allFixtures(p).find((f) => f.id === id);
  if (found === undefined) throw new Error(`no fixture ${id}`);
  return found;
};
const derivedIds = (p: TournamentProjection): string[] =>
  allFixtures(p)
    .filter((f) => f.derived === true)
    .map((f) => f.id);
const row = (p: TournamentProjection, stageId: string, entryId: string) =>
  p.stages.find((s) => s.stageId === stageId)?.standings.find((s) => s.entryId === entryId);

/**
 * Every result of `groupId` in plan8, the side placed earlier in `order` winning, so the group
 * finishes in `order`.
 */
function groupInOrder(groupId: string, order: readonly string[]): GivenResult[] {
  return allFixtures(project({ ...base8, results: [] }))
    .filter((f) => f.stageId === 'grp' && f.groupId === groupId)
    .map((f) => {
      const a = order.indexOf(f.a ?? '');
      const b = order.indexOf(f.b ?? '');
      return result(f.id, a < b ? winA : winB);
    });
}

describe('derived walkovers: groups', () => {
  const round1 = [result('grp-g1-r1-m1'), result('grp-g1-r1-m2')];

  it("turns a withdrawn entry's remaining group fixtures into walkovers for the opponents", () => {
    const p = project({ ...group4, results: round1, withdrawn: [out('p3', 1000)] });
    expect(fixture(p, 'grp-g1-r2-m2')).toMatchObject({
      a: 'p1',
      b: 'p3',
      status: 'done',
      outcome: { kind: 'walkover', winner: 'A' },
      derived: true,
    });
    expect(fixture(p, 'grp-g1-r3-m1')).toMatchObject({
      a: 'p3',
      b: 'p4',
      status: 'done',
      outcome: { kind: 'walkover', winner: 'B' },
      derived: true,
    });
    expect(fixture(p, 'grp-g1-r1-m2')).not.toHaveProperty('derived');
    expect(fixture(p, 'grp-g1-r2-m1')).not.toHaveProperty('derived');
    expect(p.stages[0]?.pending.map((f) => f.id)).toEqual(['grp-g1-r2-m1', 'grp-g1-r3-m2']);
  });

  it('tallies a derived walkover with match points 2 / 0 (ITTF Reg 3.7.5.1)', () => {
    const p = project({ ...group4, results: round1, withdrawn: [out('p3', 1000)] });
    // p3: lost a played match (1) and two walkovers (0 each).
    expect(row(p, 'grp', 'p3')).toMatchObject({ played: 3, won: 0, lost: 3, matchPoints: 1 });
    expect(row(p, 'grp', 'p1')).toMatchObject({ played: 2, won: 2, lost: 0, matchPoints: 4 });
    expect(row(p, 'grp', 'p4')).toMatchObject({ played: 2, won: 1, lost: 1, matchPoints: 3 });
  });

  it('derives every fixture of an entry that withdrew before playing', () => {
    const p = project({ ...group4, results: [], withdrawn: [out('p3', 1)] });
    expect(derivedIds(p)).toEqual(['grp-g1-r1-m2', 'grp-g1-r2-m2', 'grp-g1-r3-m1']);
  });

  it("keeps a given result on a withdrawn entry's fixture instead of deriving it", () => {
    const results = [...round1, result('grp-g1-r3-m1', winA)];
    const p = project({ ...group4, results, withdrawn: [out('p3', 1000)] });
    expect(fixture(p, 'grp-g1-r3-m1')).toMatchObject({ outcome: winA, status: 'done' });
    expect(fixture(p, 'grp-g1-r3-m1')).not.toHaveProperty('derived');
    expect(derivedIds(p)).toEqual(['grp-g1-r2-m2']);
  });

  it('leaves an occupied fixture (a live match) pending while the others are derived', () => {
    const occupied = ['grp-g1-r2-m2' as FixtureId];
    const p = project({ ...group4, results: round1, withdrawn: [out('p3', 1000)], occupied });
    const live = fixture(p, 'grp-g1-r2-m2');
    expect(live).toMatchObject({ a: 'p1', b: 'p3', status: 'ready' });
    expect(live).not.toHaveProperty('outcome');
    expect(live).not.toHaveProperty('derived');
    expect(p.stages[0]?.pending.map((f) => f.id)).toContain('grp-g1-r2-m2');
    expect(derivedIds(p)).toEqual(['grp-g1-r3-m1']);
  });

  it('uses the given result of a formerly occupied fixture once its live match ended', () => {
    const retired: MatchOutcome = { kind: 'retired', winner: 'A', games: [[7, 3]] };
    const results = [...round1, result('grp-g1-r2-m2', retired)];
    const p = project({ ...group4, results, withdrawn: [out('p3', 1000)], occupied: [] });
    expect(fixture(p, 'grp-g1-r2-m2')).toMatchObject({ outcome: retired, status: 'done' });
    expect(fixture(p, 'grp-g1-r2-m2')).not.toHaveProperty('derived');
    expect(derivedIds(p)).toEqual(['grp-g1-r3-m1']);
  });

  it('derives nothing without withdrawals, and an empty list or unknown entry changes nothing', () => {
    const plain = project({ ...group4, results: round1 });
    expect(derivedIds(plain)).toEqual([]);
    expect(project({ ...group4, results: round1, withdrawn: [] })).toEqual(plain);
    expect(project({ ...group4, results: round1, withdrawn: [out('nobody', 1)] })).toEqual(plain);
  });

  it('passes the error of a given result through when entries have withdrawn', () => {
    const r = result('grp-g1-r1-m1');
    expect(projectTournament({ ...group4, results: [r, r], withdrawn: [out('p3', 1)] })).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_RESULT', details: { fixtureId: 'grp-g1-r1-m1' } },
    });
  });
});

describe('derived walkovers: knockout', () => {
  const groups = [
    ...groupInOrder('g1', ['e1', 'e4', 'e5', 'e8']),
    ...groupInOrder('g2', ['e2', 'e3', 'e6', 'e7']),
  ];

  it('derives r2 for a withdrawn winner once its other side is known; the opponent advances', () => {
    const withdrawn = [out('e1', 5)];
    const semi1 = project({ ...base8, results: [...groups, result('ko-r1-m1')], withdrawn });
    expect(fixture(semi1, 'ko-r1-m1')).toMatchObject({ a: 'e1', b: 'e3', status: 'done' });
    expect(fixture(semi1, 'ko-r2-m1')).toMatchObject({ a: 'e1', b: null, status: 'waiting' });
    expect(fixture(semi1, 'ko-r2-m1')).not.toHaveProperty('derived');

    const results = [...groups, result('ko-r1-m1'), result('ko-r1-m2', winB)];
    const p = project({ ...base8, results, withdrawn });
    expect(fixture(p, 'ko-r2-m1')).toMatchObject({
      a: 'e1',
      b: 'e2',
      outcome: { kind: 'walkover', winner: 'B' },
      derived: true,
    });
    expect(p.complete).toBe(true);
    expect(p.finalStandings.slice(0, 2).map((s) => [s.entryId, s.rank])).toEqual([
      ['e2', 1],
      ['e1', 2],
    ]);
  });

  it('accepts knockout results after a group completed through derived walkovers', () => {
    const g1 = groupInOrder('g1', ['e1', 'e4', 'e5', 'e8']).filter((r) => {
      const f = fixture(project({ ...base8, results: [] }), r.fixtureId);
      return f.a !== 'e8' && f.b !== 'e8';
    });
    const g2 = groupInOrder('g2', ['e2', 'e3', 'e6', 'e7']);
    const results = [...g1, ...g2, result('ko-r1-m1'), result('ko-r1-m2')];
    const p = project({ ...base8, results, withdrawn: [out('e8', 1)] });
    expect(derivedIds(p)).toEqual(['grp-g1-r1-m1', 'grp-g1-r2-m1', 'grp-g1-r3-m1']);
    expect(fixture(p, 'ko-r2-m1')).toMatchObject({ a: 'e1', b: 'e4', status: 'ready' });
  });

  describe('both sides withdrawn', () => {
    const at = (x: number, y: number) => [out('p1', x), out('p3', y), out('p4', x), out('p2', y)];
    const winners = (withdrawn: readonly Withdrawal[]) => {
      const p = project({ ...ko4, results: [], withdrawn });
      return ['ko-r1-m1', 'ko-r1-m2'].map((id) => {
        const f = fixture(p, id);
        expect(f.derived, id).toBe(true);
        return f.outcome?.winner === 'A' ? f.a : f.b;
      });
    };

    it('the draw is as assumed', () => {
      const p = project({ ...ko4, results: [] });
      expect([fixture(p, 'ko-r1-m1'), fixture(p, 'ko-r1-m2')].map((f) => [f.a, f.b])).toEqual([
        ['p1', 'p3'],
        ['p4', 'p2'],
      ]);
    });

    it('advances the side that withdrew later', () => {
      expect(winners(at(200, 100))).toEqual(['p1', 'p4']);
      expect(winners(at(100, 200))).toEqual(['p3', 'p2']);
    });

    it('advances the better seed when both withdrew at the same instant', () => {
      expect(winners(at(100, 100))).toEqual(['p1', 'p2']);
    });

    it('takes the latest at of an entry listed twice, whatever the order', () => {
      // p1 v p3: p1 withdrew at 100 and (listed again) at 300, p3 at 200 → p1's latest is later.
      const twice = (first: number, second: number) => [
        out('p1', first),
        out('p3', 200),
        out('p1', second),
      ];
      expect(winners([...twice(100, 300), out('p4', 1), out('p2', 1)])[0]).toBe('p1');
      expect(winners([...twice(300, 100), out('p4', 1), out('p2', 1)])[0]).toBe('p1');
    });

    it("compares a slot stage's own seeds, not the entries' seeds of stage 1", () => {
      // g1:1 = e8 (seed 8 in the groups, slot seed 1), g2:2 = e3 (seed 3, slot seed 4).
      const results = [
        ...groupInOrder('g1', ['e8', 'e1', 'e4', 'e5']),
        ...groupInOrder('g2', ['e2', 'e3', 'e6', 'e7']),
      ];
      const p = project({ ...base8, results, withdrawn: [out('e8', 7), out('e3', 7)] });
      expect(fixture(p, 'ko-r1-m1')).toMatchObject({
        a: 'e8',
        b: 'e3',
        outcome: { kind: 'walkover', winner: 'A' },
        derived: true,
      });
    });
  });
});

describe('deriveWithdrawals: invariants', () => {
  it('throws when a both-withdrawn tie needs a seed the rules do not know (an invariant, not a decision)', () => {
    const stages = validatePlan(ko4.plan);
    if (!stages.ok) throw new Error('plan');
    const runs = initializeRuns(stages.value, ko4.entries, ko4.seed);
    if (!runs.ok) throw new Error('init');
    // ko-r1-m1 is p1 v p3; both withdrew at the same instant, and no seed is known for either.
    const rules = withdrawalRules([out('p1', 5), out('p3', 5)], [], [], []);
    expect(() => deriveWithdrawals(runs.value, rules)).toThrow(
      /deriveWithdrawals: no seed for entry p1 on fixture ko-r1-m1/,
    );
  });
});
