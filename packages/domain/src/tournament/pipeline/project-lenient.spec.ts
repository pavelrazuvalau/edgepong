import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchOutcome, MatchRules } from '../../scoring/index.js';
import type { SeededEntry } from '../format.js';
import type { GivenResult } from './disqualifications.js';
import type { EntryId, FixtureId, StageId } from '../ids.js';
import type { TournamentPlan } from './plan.js';
import { projectLeniently } from './project-lenient.js';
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
const winB: MatchOutcome = { kind: 'played', winner: 'B', games: [[5, 11]] };
const entries: SeededEntry[] = Array.from({ length: 8 }, (_, i) => ({
  entryId: `e${i + 1}` as EntryId,
  seed: i + 1,
}));
const result = (fixtureId: string, outcome: MatchOutcome = winA): GivenResult => ({
  fixtureId: fixtureId as FixtureId,
  outcome,
  at: 0,
});

/** 8 entries, 2 groups of 4 (g1 e1 e4 e5 e8, g2 e2 e3 e6 e7), top 2 → 4-draw (g1:1 v g2:2, g1:2 v g2:1). */
const plan: TournamentPlan = {
  stages: [
    {
      stageId: 'grp' as StageId,
      formatId: 'round-robin-groups',
      config: { groupCount: 2, qualifiersPerGroup: 2, rules: ittf(1) },
      advance: { kind: 'top-per-group', count: 2 },
    },
    {
      stageId: 'ko' as StageId,
      formatId: 'single-elimination',
      config: { thirdPlace: false, rules: ittf(1) },
    },
  ],
};

function strict(results: readonly GivenResult[]): TournamentProjection {
  const res = projectTournament({ plan, entries, seed: 's', results });
  if (!res.ok) throw new Error(`project: ${res.error.code}`);
  return res.value;
}

/** Every group result, side A winning (or `outcome` in group `g1`). */
const groupResults = (g1: MatchOutcome = winA): GivenResult[] =>
  (strict([]).stages[0]?.fixtures ?? []).map((f) => result(f.id, f.groupId === 'g1' ? g1 : winA));

const lenient = (results: readonly GivenResult[], reference: TournamentProjection) =>
  projectLeniently({ plan, entries, seed: 's', results }, reference);

describe('projectLeniently', () => {
  const played = [...groupResults(), result('ko-r1-m1'), result('ko-r1-m2')];
  const reference = strict(played);

  it('equals the strict projection when every result fits the reference', () => {
    expect(lenient(played, reference)).toEqual({
      ok: true,
      value: { projection: reference, dropped: [] },
    });
  });

  it('drops results for fixtures that do not exist', () => {
    const res = lenient([...played, result('nope-r1-m1'), result('ko-r9-m1')], reference);
    expect(res.ok && res.value).toEqual({
      projection: reference,
      dropped: ['nope-r1-m1', 'ko-r9-m1'],
    });
  });

  it('drops results for fixtures that are not ready, and duplicates', () => {
    const early = [result('ko-r2-m1'), ...played, result('ko-r1-m1')];
    const res = lenient(early, reference);
    expect(res.ok && res.value).toEqual({
      projection: reference,
      dropped: ['ko-r2-m1', 'ko-r1-m1'],
    });
  });

  it('drops results whose participants differ from the reference, and what waits on them', () => {
    // Side B wins every g1 match in the reference: its g1 qualifiers differ from those of `played`.
    const other = strict([...groupResults(winB), result('ko-r1-m1'), result('ko-r1-m2')]);
    const final = result('ko-r2-m1');
    const res = lenient([...played, final], other);
    expect(res.ok && res.value.dropped).toEqual(['ko-r1-m1', 'ko-r1-m2', 'ko-r2-m1']);
    expect(res.ok && res.value.projection).toEqual(strict(groupResults()));
  });

  it('passes plan and initialize errors through', () => {
    const res = projectLeniently(
      { plan: { stages: [] }, entries, seed: 's', results: [] },
      reference,
    );
    expect(res.ok === false && res.error.code).toBe('PLAN_INVALID');
  });
});
