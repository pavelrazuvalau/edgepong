import type { MatchId } from '@edgepong/domain';
import { describe, expectTypeOf, it } from 'vitest';
import type { BusinessLog, BusinessLogEvent, CoreEvent } from '../index.js';
import type { LeagueId } from './ids.js';

// Compile-time checks (`pnpm typecheck`): a drift fails the build, not the run.
describe('CoreEvent', () => {
  it('requires matchId on every Match* event and has none on LeagueRatingParamsChanged', () => {
    type MatchEvent = Extract<CoreEvent, { readonly type: `Match${string}` }>;
    type LeagueEvent = Extract<CoreEvent, { readonly type: 'LeagueRatingParamsChanged' }>;
    expectTypeOf<MatchEvent['matchId']>().toEqualTypeOf<MatchId>();
    expectTypeOf<keyof LeagueEvent>().toEqualTypeOf<'type' | 'leagueId'>();
    const leagueId = '' as LeagueId;
    // @ts-expect-error a match event without its match
    const noMatch: CoreEvent = { type: 'MatchFinished', leagueId };
    // @ts-expect-error a league event names no match
    const withMatch: CoreEvent = { type: 'LeagueRatingParamsChanged', leagueId, matchId: '' };
    expectTypeOf(noMatch).toEqualTypeOf<CoreEvent>();
    expectTypeOf(withMatch).toEqualTypeOf<CoreEvent>();
  });
});

describe('BusinessLog (public API)', () => {
  it('is exported with its event keys', () => {
    expectTypeOf<BusinessLog['event']>().toEqualTypeOf<BusinessLogEvent>();
  });
});
