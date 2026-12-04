import type { LiveMatchState, MatchOutcome, MatchRules, ScoreEvent } from '@edgepong/contracts';
import { eloCalculator, type EloParams } from '@edgepong/domain/rating';
import {
  AppendEventsInput,
  EloParams as ContractEloParams,
  MatchRules as ContractMatchRules,
} from '@edgepong/contracts';
import { isUuidV7 } from '@edgepong/domain';
import { validateRules } from '@edgepong/domain/scoring';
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

// The contracts cannot import the domain, so their MatchRules check is a copy of `validateRules`: prove both accept
// the same values over every combination of valid and invalid field values.
describe('MatchRules: contracts ↔ domain', () => {
  const values = {
    gamesToWin: [0, 1, 2, 3, 4, 5, '3'],
    pointsPerGame: [11, 21, 15],
    winBy: [2, 3],
    servesPerTurn: [2, 5, 3],
    deuceServesPerTurn: [1, 2],
    swapEndsInDecider: [true, false, 'yes'],
  } as const;
  const combinations = Object.entries(values).reduce<Record<string, unknown>[]>(
    (acc, [field, options]) => acc.flatMap((r) => options.map((v) => ({ ...r, [field]: v }))),
    [{}],
  );
  const base = combinations.find((r) => validateRules(r).ok);

  it('judge every combination of field values alike', () => {
    const disagreements = combinations.filter(
      (r) => ContractMatchRules.safeParse(r).success !== validateRules(r).ok,
    );
    expect(combinations.length).toBe(7 * 3 * 2 * 3 * 2 * 3);
    expect(disagreements).toEqual([]);
  });

  it.each([
    ['a missing field', (r: object) => ({ ...r, winBy: undefined })],
    ['null', () => null],
    ['an array', () => []],
  ])('judge %s alike', (_name, patch) => {
    const input: unknown = patch(base ?? {});
    expect(ContractMatchRules.safeParse(input).success).toBe(validateRules(input).ok);
  });

  it('differ on purpose on an extra field: the contract (the boundary) rejects it, the domain drops it', () => {
    const input = { ...base, extra: 1 };
    expect(ContractMatchRules.safeParse(input).success).toBe(false);
    expect(validateRules(input)).toEqual({ ok: true, value: base });
  });
});

// The contracts' UUID v7 check (event ids) is a copy of the domain's `UUID_V7`: prove both accept the same ids.
describe('UUID v7: contracts ↔ domain', () => {
  const eventId = AppendEventsInput.shape.events.element.shape.eventId;
  it.each([
    ['a lower-case v7', '0190a6f3-7b2c-7def-8abc-0123456789ab'],
    ['variant 9', '0190a6f3-7b2c-7def-9abc-0123456789ab'],
    ['variant b', '0190a6f3-7b2c-7def-babc-0123456789ab'],
    ['upper case', '0190A6F3-7B2C-7DEF-8ABC-0123456789AB'],
    ['upper case in one group', '0190A6F3-7b2c-7def-8abc-0123456789ab'],
    ['upper-case variant', '0190a6f3-7b2c-7def-8ABC-0123456789ab'],
    ['a v4', '0190a6f3-7b2c-4def-8abc-0123456789ab'],
    ['variant c', '0190a6f3-7b2c-7def-cabc-0123456789ab'],
    ['too short', '0190a6f3-7b2c-7def-8abc-0123456789a'],
    ['no dashes', '0190a6f37b2c7def8abc0123456789ab'],
    ['padded', ' 0190a6f3-7b2c-7def-8abc-0123456789ab'],
    ['empty', ''],
  ])('judge %s alike', (_name, id) => {
    expect(eventId.safeParse(id).success).toBe(isUuidV7(id));
  });
});
