/**
 * The public surface of `@edgepong/domain/tournament` (spec 2026-12-05 §8): what is exported,
 * readonly types, and `TournamentError` details typed per code.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { GamesToWin, MatchRules, ResultProblem } from '../scoring/index.js';
import * as tournament from './index.js';
import type {
  CorrectionInput,
  EntryId,
  Fixture,
  FixtureId,
  FixtureStatus,
  GivenResult,
  PlanInvalidReason,
  SeededEntry,
  Slot,
  Standing,
  StageId,
  StagePlan,
  TournamentError,
  TournamentErrorCode,
  TournamentErrorDetails,
  TournamentPlan,
  TournamentProjection,
  TournamentStanding,
} from './index.js';

type ErrorOf<C extends TournamentErrorCode> = Extract<TournamentError, { code: C }>;

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

describe('tournament public API', () => {
  it('exports validatePlan', () => {
    const plan: TournamentPlan = {
      stages: [
        {
          stageId: 'grp' as StageId,
          formatId: 'round-robin-groups',
          config: { groupCount: 2, qualifiersPerGroup: 1, rules: ittf(2) },
          advance: { kind: 'top-per-group', count: 1 },
        },
        {
          stageId: 'ko' as StageId,
          formatId: 'single-elimination',
          config: { thirdPlace: false, rules: ittf(2) },
          advance: { kind: 'top-per-group', count: 1 },
        },
      ],
    };
    expect(tournament.validatePlan(plan)).toEqual({
      ok: false,
      error: { code: 'PLAN_INVALID', details: { stageId: 'ko', reason: 'advance-on-last' } },
    });
  });

  it('keeps the draw internals and format states out of the exports', () => {
    expect(Object.keys(tournament)).not.toContain('drawBracket');
    expect(Object.keys(tournament)).not.toContain('bracketSize');
  });
});

describe('tournament public types', () => {
  it('uses readonly arrays and fields', () => {
    expectTypeOf<TournamentProjection['stages'][number]['fixtures']>().toEqualTypeOf<
      readonly Fixture[]
    >();
    expectTypeOf<Fixture>().toEqualTypeOf<Readonly<Fixture>>();
    expectTypeOf<Standing>().toEqualTypeOf<Readonly<Standing>>();
    expectTypeOf<SeededEntry>().toEqualTypeOf<Readonly<SeededEntry>>();
    expectTypeOf<Slot>().toEqualTypeOf<Readonly<Slot>>();
    expectTypeOf<StagePlan>().toEqualTypeOf<Readonly<StagePlan>>();
    expectTypeOf<TournamentProjection>().toEqualTypeOf<Readonly<TournamentProjection>>();
    expectTypeOf<CorrectionInput['started']>().toEqualTypeOf<readonly FixtureId[]>();
    expectTypeOf<Standing['provisional']>().toEqualTypeOf<boolean>();
    expectTypeOf<TournamentStanding>().toEqualTypeOf<Readonly<TournamentStanding>>();
    expectTypeOf<TournamentStanding['disqualified']>().toEqualTypeOf<boolean>();
    expectTypeOf<TournamentProjection['finalStandings']>().toEqualTypeOf<
      readonly TournamentStanding[]
    >();
    expectTypeOf<GivenResult['at']>().toEqualTypeOf<number>();
    expectTypeOf<CorrectionInput['correction']>().toEqualTypeOf<GivenResult>();
  });

  it('types error details per code', () => {
    expectTypeOf<ErrorOf<'UNKNOWN_FIXTURE'>['details']>().toEqualTypeOf<{
      readonly fixtureId: FixtureId;
    }>();
    expectTypeOf<ErrorOf<'FIXTURE_NOT_READY'>['details']>().toEqualTypeOf<{
      readonly fixtureId: FixtureId;
      readonly status: Exclude<FixtureStatus, 'ready'>;
    }>();
    expectTypeOf<ErrorOf<'RESULT_INVALID'>['details']>().toEqualTypeOf<{
      readonly fixtureId: FixtureId;
      readonly game: number;
      readonly problem: ResultProblem;
    }>();
    expectTypeOf<ErrorOf<'CONFIG_INVALID'>['details']['field']>().toEqualTypeOf<string>();
    expectTypeOf<ErrorOf<'CONFIG_INVALID'>['details']['stageId']>().toEqualTypeOf<
      StageId | undefined
    >();
    expectTypeOf<ErrorOf<'ENTRIES_INVALID'>['details']['reason']>().toEqualTypeOf<
      | 'duplicate-entry'
      | 'duplicate-seed'
      | 'too-few'
      | 'order-repeats'
      | 'order-not-entered'
      | 'order-missing'
    >();
    expectTypeOf<
      Extract<ErrorOf<'ENTRIES_INVALID'>['details'], { readonly entryId: EntryId }>['reason']
    >().toEqualTypeOf<'order-repeats' | 'order-not-entered' | 'order-missing'>();
    expectTypeOf<ErrorOf<'PLAN_INVALID'>['details']['reason']>().toEqualTypeOf<PlanInvalidReason>();
    expectTypeOf<TournamentErrorDetails['UNKNOWN_STRATEGY']>().toEqualTypeOf<{
      readonly id: string;
    }>();
  });
});
