import { describe, expect, expectTypeOf, it } from 'vitest';
import type { ScoreEvent, ScoringError, ScoringErrorCode, ScoringErrorDetails } from './events.js';
import { foldMatch } from './fold.js';
import { scoringPresets } from './rules.js';
import type { ResultProblem } from './validate-result.js';

type ErrorOf<C extends ScoringErrorCode> = Extract<ScoringError, { code: C }>;

const rules = () => {
  const preset = scoringPresets.get('ittf-11');
  if (!preset.ok) throw new Error('ittf-11 preset missing');
  return preset.value.rules(2);
};

describe('ScoringError details (types)', () => {
  it('types details per code', () => {
    expectTypeOf<ErrorOf<'RESULT_INVALID'>['details']>().toEqualTypeOf<
      ScoringErrorDetails['RESULT_INVALID']
    >();
    expectTypeOf<ScoringErrorDetails['RESULT_INVALID']>().toEqualTypeOf<{
      readonly game: number;
      readonly problem: ResultProblem;
    }>();
    expectTypeOf<ErrorOf<'POINT_REASON_INVALID'>['details']>().toEqualTypeOf<{
      readonly reason: string;
    }>();
    expectTypeOf<keyof ErrorOf<'MATCH_FINISHED'>>().toEqualTypeOf<'code' | 'atIndex'>();
  });
});

describe('ScoringError details (runtime)', () => {
  it('POINT_REASON_INVALID names the rejected reason', () => {
    const events: ScoreEvent[] = [
      { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
      { type: 'point.won', side: 'A', reason: 'expedite-13-returns' },
    ];
    expect(foldMatch(rules(), events)).toEqual({
      ok: false,
      error: {
        code: 'POINT_REASON_INVALID',
        details: { reason: 'expedite-13-returns' },
        atIndex: 1,
      },
    });
  });

  it('codes without details carry only code and atIndex', () => {
    const r = foldMatch(rules(), [{ type: 'point.won', side: 'A' }]);
    expect(r).toEqual({ ok: false, error: { code: 'MATCH_NOT_STARTED', atIndex: 0 } });
  });
});
