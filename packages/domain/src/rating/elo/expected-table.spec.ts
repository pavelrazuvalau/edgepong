import { describe, expect, it } from 'vitest';
import { computeExpectedTable } from './expected-table.generate.js';
import { EXPECTED_E9 } from './expected-table.js';
import { expectedScoreE9 } from './expected.js';

describe('EXPECTED_E9', () => {
  it('matches the generator', () => expect(EXPECTED_E9).toEqual(computeExpectedTable()));
  it('is anchored', () => {
    expect(EXPECTED_E9).toHaveLength(2001);
    expect(EXPECTED_E9[0]).toBe(500_000_000);
    expect(EXPECTED_E9[400]).toBe(909_090_909);
  });
  it('is monotonic', () =>
    EXPECTED_E9.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(EXPECTED_E9[i]!)));
});

describe('expectedScoreE9', () => {
  it('mirrors negative differences', () => {
    expect(expectedScoreE9(1500, 1900)).toBe(1e9 - 909_090_909);
    expect(expectedScoreE9(3000, 100)).toBe(EXPECTED_E9[2000]); // clamped
  });
  it('is one half for equal ratings', () => expect(expectedScoreE9(1500, 1500)).toBe(500_000_000));
});
