import { describe, expect, it } from 'vitest';
import { ErrorCode } from './error-code.js';

describe('ErrorCode', () => {
  it('accepts every catalog code', () => {
    for (const c of [
      'VALIDATION_FAILED',
      'NOT_FOUND',
      'BAD_REQUEST',
      'INTERNAL_ERROR',
      'RATE_LIMITED',
      'PLAYER_NOT_FOUND',
      'LEAGUE_NOT_FOUND',
      'MATCH_NOT_FOUND',
      'NOT_A_MEMBER',
      'ALREADY_A_MEMBER',
      'SAME_PLAYER',
      'MATCH_NOT_LIVE',
      'MATCH_NOT_FINISHED',
      'MATCH_DELETED',
      'RESULT_INVALID',
      'RULES_INVALID',
      'RATING_PARAMS_INVALID',
      'EVENT_REJECTED',
      'CONFIRMATION_REQUIRED',
      'PROFILE_EXISTS',
      'CONCURRENT_MODIFICATION',
      'STORAGE_UNAVAILABLE',
      'STORAGE_VERSION_UNSUPPORTED',
      'STORAGE_CORRUPTED',
    ]) {
      expect(ErrorCode.safeParse(c).success).toBe(true);
    }
  });
  it('rejects an unknown code', () => {
    expect(ErrorCode.safeParse('TEAPOT').success).toBe(false);
  });
});
