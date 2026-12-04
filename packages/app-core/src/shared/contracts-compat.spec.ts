import type { LiveMatchState, MatchOutcome, MatchRules, ScoreEvent } from '@edgepong/contracts';
import { eloCalculator, type EloParams } from '@edgepong/domain/rating';
import { EloParams as ContractEloParams } from '@edgepong/contracts';
import type * as Domain from '@edgepong/domain/scoring';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { EloParams as ContractEloParamsSchema } from '@edgepong/contracts';
import type { RecordKind as ContractRecordKind } from '@edgepong/contracts';
import type { LeagueRecord } from '../leagues/league.record.js';
import type { RecordKind } from './records.js';

// Compile-time proof that the zod-only contracts and the domain types describe the same values
// (spec 4a §4.1): a drift fails `pnpm typecheck`.
describe('contracts ↔ domain types', () => {
  it('MatchRules', () => {
    expectTypeOf<z.infer<typeof MatchRules>>().toEqualTypeOf<Domain.MatchRules>();
  });

  it('ScoreEvent', () => {
    expectTypeOf<z.infer<typeof ScoreEvent>>().toEqualTypeOf<Domain.ScoreEvent>();
  });

  it('MatchOutcome', () => {
    expectTypeOf<z.infer<typeof MatchOutcome>>().toEqualTypeOf<Domain.MatchOutcome>();
  });

  it('LiveMatchState', () => {
    expectTypeOf<LiveMatchState>().toEqualTypeOf<Domain.InProgressState>();
  });

  it('EloParams of the league record', () => {
    expectTypeOf<LeagueRecord['rating']['params']>().toEqualTypeOf<EloParams>();
  });

  it('EloParams of the league contract', () => {
    expectTypeOf<ContractEloParamsSchema>().toEqualTypeOf<EloParams>();
  });

  it('RecordKind of the verify view is the record catalog', () => {
    expectTypeOf<ContractRecordKind>().toEqualTypeOf<RecordKind>();
  });
});

// The contracts cannot import the domain, so their Elo ranges are a copy: prove both judge the bounds alike.
describe('EloParams ranges: contracts ↔ domain', () => {
  const base = { initialRating: 1500, provisionalK: 40, provisionalMatches: 10, k: 20 };
  it.each([
    ['initialRating', 100, 3000],
    ['provisionalK', 1, 100],
    ['provisionalMatches', 0, 100],
    ['k', 1, 100],
  ] as const)('%s accepts %i…%i and nothing outside', (field, min, max) => {
    for (const [value, valid] of [
      [min - 1, false],
      [min, true],
      [max, true],
      [max + 1, false],
    ] as const) {
      const input = { ...base, [field]: value };
      expect(ContractEloParams.safeParse(input).success).toBe(valid);
      expect(eloCalculator.validateParams(input).ok).toBe(valid);
    }
  });
});
