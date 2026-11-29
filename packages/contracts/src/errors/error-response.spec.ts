import { describe, expect, it } from 'vitest';
import { ErrorResponse } from './error-response.js';

const TRACE = 't_0190a5c0-7b3e-7c4d-8a1f-2b3c4d5e6f70';

describe('ErrorResponse', () => {
  it('parses with and without traceId', () => {
    expect(ErrorResponse.safeParse({ error: { code: 'NOT_FOUND', message: 'x' } }).success).toBe(
      true,
    );
    expect(
      ErrorResponse.safeParse({ error: { code: 'NOT_FOUND', message: 'x', traceId: TRACE } })
        .success,
    ).toBe(true);
  });
  it('rejects unknown code, bad traceId and missing message', () => {
    expect(ErrorResponse.safeParse({ error: { code: 'NOPE', message: 'x' } }).success).toBe(false);
    expect(
      ErrorResponse.safeParse({ error: { code: 'NOT_FOUND', message: 'x', traceId: 'bad' } })
        .success,
    ).toBe(false);
    expect(ErrorResponse.safeParse({ error: { code: 'NOT_FOUND' } }).success).toBe(false);
  });
});
