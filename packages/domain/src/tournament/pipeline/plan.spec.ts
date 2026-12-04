import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchRules } from '../../scoring/index.js';
import type { StageId } from '../ids.js';
import { roundRobinGroups } from '../formats/round-robin-groups/format.js';
import { singleElimination } from '../formats/single-elimination/format.js';
import { validatePlan, type Advancement, type StagePlan } from './plan.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const groups = (stageId: string, extra: Partial<StagePlan> = {}): StagePlan => ({
  stageId: stageId as StageId,
  formatId: 'round-robin-groups',
  config: { groupCount: 2, qualifiersPerGroup: 1, rules: ittf(2) },
  ...extra,
});
const knockout = (stageId: string, extra: Partial<StagePlan> = {}): StagePlan => ({
  stageId: stageId as StageId,
  formatId: 'single-elimination',
  config: { thirdPlace: false, rules: ittf(2) },
  ...extra,
});
const top = (count: number): Advancement => ({ kind: 'top-per-group', count });

const invalid = (stageId: string, reason: string, extra: Record<string, string> = {}) => ({
  ok: false,
  error: { code: 'PLAN_INVALID', details: { stageId, reason, ...extra } },
});

describe('validatePlan', () => {
  it('resolves formats and validated configs for a groups → knockout plan', () => {
    const res = validatePlan({
      stages: [groups('grp', { advance: top(1) }), knockout('ko')],
    });
    expect(res).toEqual({
      ok: true,
      value: [
        {
          stageId: 'grp',
          format: roundRobinGroups,
          config: { groupCount: 2, qualifiersPerGroup: 1, rules: ittf(2) },
          advance: { kind: 'top-per-group', count: 1 },
        },
        {
          stageId: 'ko',
          format: singleElimination,
          config: { thirdPlace: false, rules: ittf(2) },
        },
      ],
    });
  });

  it('accepts a single stage without advance', () => {
    const res = validatePlan({ stages: [knockout('ko')] });
    expect(res.ok).toBe(true);
  });

  it('rejects an empty plan', () => {
    expect(validatePlan({ stages: [] })).toEqual({
      ok: false,
      error: { code: 'PLAN_INVALID', details: { reason: 'empty' } },
    });
  });

  it('rejects an unknown format', () => {
    expect(validatePlan({ stages: [knockout('ko', { formatId: 'swiss' })] })).toEqual(
      invalid('ko', 'unknown-format'),
    );
  });

  it("rejects a config the format refuses, naming the format's field", () => {
    expect(
      validatePlan({
        stages: [groups('grp', { config: { groupCount: 2 }, advance: top(1) }), knockout('ko')],
      }),
    ).toEqual(invalid('grp', 'config', { field: 'qualifiersPerGroup' }));
  });

  it('rejects a duplicate stage id', () => {
    expect(validatePlan({ stages: [groups('s', { advance: top(1) }), knockout('s')] })).toEqual(
      invalid('s', 'duplicate-stage'),
    );
  });

  it("rejects a stage id that, with '-', prefixes another: fixture ids would be ambiguous", () => {
    // Stage `a` and stage `a-g1` would both own fixture id `a-g1-r1-m1`.
    expect(validatePlan({ stages: [groups('a', { advance: top(1) }), knockout('a-g1')] })).toEqual(
      invalid('a-g1', 'stage-id', { conflictsWith: 'a' }),
    );
    expect(validatePlan({ stages: [groups('a-g1', { advance: top(1) }), knockout('a')] })).toEqual(
      invalid('a', 'stage-id', { conflictsWith: 'a-g1' }),
    );
    expect(
      validatePlan({ stages: [groups('grp', { advance: top(1) }), knockout('grpko')] }).ok,
    ).toBe(true);
  });

  it('rejects a stage before the last without advance', () => {
    expect(validatePlan({ stages: [groups('grp'), knockout('ko')] })).toEqual(
      invalid('grp', 'advance-missing'),
    );
  });

  it('rejects advance on a format without advancement (knockout)', () => {
    expect(
      validatePlan({ stages: [knockout('ko', { advance: top(1) }), knockout('ko2')] }),
    ).toEqual(invalid('ko', 'advance-not-supported'));
  });

  it('reports advance on the last stage as advance-on-last even when the format has no advancement', () => {
    expect(validatePlan({ stages: [knockout('ko', { advance: top(1) })] })).toEqual(
      invalid('ko', 'advance-on-last'),
    );
  });

  it('rejects advance on the last stage', () => {
    expect(validatePlan({ stages: [groups('grp', { advance: top(1) })] })).toEqual(
      invalid('grp', 'advance-on-last'),
    );
  });

  it("rejects advance.count other than the round-robin's qualifiersPerGroup (Reg 3.7.5.5)", () => {
    // qualifiersPerGroup 1 schedules positions 1–2 last; two qualifiers would need 2–3.
    expect(validatePlan({ stages: [groups('grp', { advance: top(2) }), knockout('ko')] })).toEqual(
      invalid('grp', 'advance-count'),
    );
  });

  it.each([
    ['zero', top(0)],
    ['fractional', top(1.5)],
    ['unknown kind', { kind: 'all', count: 1 } as unknown as Advancement],
  ])('rejects an invalid advance (%s)', (_name, advance) => {
    expect(validatePlan({ stages: [groups('grp', { advance }), knockout('ko')] })).toEqual(
      invalid('grp', 'advance-invalid'),
    );
  });
});
