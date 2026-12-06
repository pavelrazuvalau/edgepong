import type { ErrorCode } from '@edgepong/contracts';
import type { TournamentErrorDetails } from '@edgepong/domain/tournament';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import {
  appError,
  fromZod,
  type AppCoreErrorCode,
  type AppCoreErrorDetails,
} from './app-core-error.js';
import type { StorageErrorCode } from './storage-error.js';

describe('appError', () => {
  it('builds an error with typed details', () => {
    expect(appError('PLAYER_NOT_FOUND', { playerId: 'p1' })).toEqual({
      code: 'PLAYER_NOT_FOUND',
      details: { playerId: 'p1' },
    });
  });

  it('builds an error without details for a code that has none', () => {
    expect(appError('CONFIRMATION_REQUIRED')).toEqual({ code: 'CONFIRMATION_REQUIRED' });
  });

  it('covers the catalog except storage and transport codes', () => {
    type NotFromUseCases = 'NOT_FOUND' | 'BAD_REQUEST' | 'INTERNAL_ERROR' | 'RATE_LIMITED';
    expectTypeOf<AppCoreErrorCode>().toEqualTypeOf<
      Exclude<ErrorCode, NotFromUseCases | StorageErrorCode>
    >();
  });
});

describe('tournament and import error details', () => {
  it('types the details of the tournament and import codes', () => {
    expect(appError('TOURNAMENT_NOT_FOUND', { tournamentId: 't' }).code).toBe(
      'TOURNAMENT_NOT_FOUND',
    );
    expectTypeOf<AppCoreErrorDetails['TOURNAMENT_NOT_DRAFT']>().toEqualTypeOf<{
      readonly tournamentId: string;
      readonly status: 'drawn' | 'cancelled';
    }>();
    expectTypeOf<AppCoreErrorDetails['TOURNAMENT_HAS_MATCHES']>().toEqualTypeOf<{
      readonly tournamentId: string;
      readonly matchCount: number;
    }>();
    expectTypeOf<AppCoreErrorDetails['PLAN_INVALID']>().toEqualTypeOf<
      TournamentErrorDetails['PLAN_INVALID']
    >();
    expectTypeOf<AppCoreErrorDetails['ENTRIES_INVALID']>().toEqualTypeOf<
      TournamentErrorDetails['ENTRIES_INVALID']
    >();
    expectTypeOf<AppCoreErrorDetails['FIXTURE_NOT_READY']['status']>().toEqualTypeOf<
      'waiting' | 'ready' | 'bye' | 'done' | 'unknown'
    >();
    expectTypeOf<AppCoreErrorDetails['FIXTURE_NOT_READY']['reason']>().toEqualTypeOf<
      'unknown-fixture' | 'not-pending' | 'no-match' | 'side-out'
    >();
    expectTypeOf<AppCoreErrorDetails['CORRECTION_AFFECTS_BRACKET']['voided']>().toEqualTypeOf<
      readonly { readonly fixtureId: string; readonly matchId: string }[]
    >();
    expectTypeOf<AppCoreErrorDetails['IMPORT_INVALID']['step']>().toEqualTypeOf<
      'envelope' | 'schema' | 'unique' | 'reference' | 'derived'
    >();
    expectTypeOf<AppCoreErrorDetails['IMPORT_VERSION_UNSUPPORTED']>().toEqualTypeOf<{
      readonly formatVersion: number;
      readonly supported: number;
    }>();
  });
});

describe('fromZod', () => {
  const Input = z.strictObject({
    displayName: z.string().min(1),
    tags: z.array(z.string()),
  });

  it('maps every issue to its dot-joined path and code', () => {
    const parsed = Input.safeParse({ displayName: '', tags: ['ok', 7] });
    if (parsed.success) throw new Error('expected a parse failure');
    expect(fromZod(parsed.error)).toEqual({
      code: 'VALIDATION_FAILED',
      details: {
        issues: [
          { path: 'displayName', issue: 'too_small' },
          { path: 'tags.1', issue: 'invalid_type' },
        ],
      },
    });
  });

  it('reports an issue with the input itself at the empty path', () => {
    const parsed = Input.safeParse('not an object');
    if (parsed.success) throw new Error('expected a parse failure');
    expect(fromZod(parsed.error).details.issues).toEqual([{ path: '', issue: 'invalid_type' }]);
  });
});
