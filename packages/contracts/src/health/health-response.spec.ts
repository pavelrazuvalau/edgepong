import { describe, expect, it } from 'vitest';
import { HealthResponse } from './health-response.js';

describe('HealthResponse', () => {
  it('parses a valid sample', () => {
    expect(
      HealthResponse.safeParse({ status: 'ok', version: '0.0.0+dev', commit: 'unknown' }).success,
    ).toBe(true);
  });
  it('rejects status down and missing fields', () => {
    expect(HealthResponse.safeParse({ status: 'down', version: 'v', commit: 'c' }).success).toBe(
      false,
    );
    expect(HealthResponse.safeParse({ status: 'ok', version: 'v' }).success).toBe(false);
  });
});
