import type { LiveMatchState, MatchOutcome, MatchRules, ScoreEvent } from '@edgepong/contracts';
import type { EloParams } from '@edgepong/domain/rating';
import type * as Domain from '@edgepong/domain/scoring';
import { describe, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { EloParams as ContractEloParamsSchema } from '@edgepong/contracts';
import type { RecordKind as ContractRecordKind } from '@edgepong/contracts';
import { EloParamsField } from '../leagues/league.record.js';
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
    expectTypeOf<z.infer<typeof EloParamsField>>().toEqualTypeOf<EloParams>();
  });

  it('EloParams of the league contract', () => {
    expectTypeOf<ContractEloParamsSchema>().toEqualTypeOf<EloParams>();
  });

  it('RecordKind of the verify view is the record catalog', () => {
    expectTypeOf<ContractRecordKind>().toEqualTypeOf<RecordKind>();
  });
});
