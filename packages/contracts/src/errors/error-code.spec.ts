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
    ]) {
      expect(ErrorCode.safeParse(c).success).toBe(true);
    }
  });
  it('rejects an unknown code', () => {
    expect(ErrorCode.safeParse('TEAPOT').success).toBe(false);
  });
});
