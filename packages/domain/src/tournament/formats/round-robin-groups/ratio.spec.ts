import { describe, expect, it } from 'vitest';
import { compareRatio, type Ratio } from './ratio.js';

const r = (won: number, lost: number): Ratio => ({ won, lost });
const sign = (x: Ratio, y: Ratio): number => Math.sign(compareRatio(x, y));

describe('compareRatio', () => {
  it('compares finite ratios by cross-multiplication', () => {
    expect(sign(r(5, 3), r(4, 5))).toBe(1);
    expect(sign(r(4, 5), r(5, 3))).toBe(-1);
    expect(sign(r(2, 4), r(1, 2))).toBe(0);
  });

  it('x/0 ranks above any finite ratio', () => {
    expect(sign(r(1, 0), r(100, 1))).toBe(1);
    expect(sign(r(100, 1), r(1, 0))).toBe(-1);
  });

  it('x/0 and y/0 are equal (both infinite)', () => {
    expect(sign(r(5, 0), r(3, 0))).toBe(0);
  });

  it('0/0 equals 0/0', () => {
    expect(compareRatio(r(0, 0), r(0, 0))).toBe(0);
  });

  it('0/0 (no losses) ranks above 0/x, below any positive ratio and x/0', () => {
    expect(sign(r(0, 0), r(0, 3))).toBe(1);
    expect(sign(r(0, 3), r(0, 0))).toBe(-1);
    expect(sign(r(0, 0), r(1, 9))).toBe(-1);
    expect(sign(r(0, 0), r(2, 0))).toBe(-1);
  });

  it('0/x and 0/y are equal (both zero)', () => {
    expect(sign(r(0, 2), r(0, 7))).toBe(0);
  });

  it('never returns NaN', () => {
    const all = [r(0, 0), r(0, 1), r(1, 0), r(3, 2), r(2, 3)];
    for (const x of all) for (const y of all) expect(Number.isNaN(compareRatio(x, y))).toBe(false);
  });

  it('is antisymmetric and transitive over a mixed sample', () => {
    const all = [r(0, 0), r(0, 1), r(0, 4), r(1, 0), r(6, 0), r(3, 2), r(2, 3), r(4, 6), r(1, 1)];
    for (const x of all) {
      for (const y of all) {
        expect(sign(x, y)).toBe(-sign(y, x) || 0);
        for (const z of all) {
          if (sign(x, y) >= 0 && sign(y, z) >= 0) expect(sign(x, z)).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
