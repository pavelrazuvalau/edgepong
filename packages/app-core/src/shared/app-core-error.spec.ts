import type { ErrorCode } from '@edgepong/contracts';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { appError, fromZod, type AppCoreErrorCode } from './app-core-error.js';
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
