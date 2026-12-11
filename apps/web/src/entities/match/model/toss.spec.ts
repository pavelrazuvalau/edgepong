import { describe, expect, it } from 'vitest';
import { seededRandom, type RandomSource } from '../../../shared/lib/random';
import { drawToss } from './toss';

const fixed = (...values: number[]): RandomSource => {
  let i = 0;
  return { nextUint32: () => values[i++ % values.length] ?? 0 };
};

describe('drawToss', () => {
  it('is fair over 10 000 draws, with bounces in 6…11 whose parity lands on the side', () => {
    const random = seededRandom(20261211);
    const counts = new Map<number, number>();
    let left = 0;
    for (let i = 0; i < 10_000; i += 1) {
      const { serving, bounces } = drawToss(random);
      if (serving === 'left') left += 1;
      expect(bounces).toBeGreaterThanOrEqual(6);
      expect(bounces).toBeLessThanOrEqual(11);
      expect(bounces % 2 === 0 ? 'left' : 'right').toBe(serving);
      counts.set(bounces, (counts.get(bounces) ?? 0) + 1);
    }
    expect(left / 10_000).toBeGreaterThanOrEqual(0.48);
    expect(left / 10_000).toBeLessThanOrEqual(0.52);
    // Uniform among the three counts of each side: each near a sixth of the draws.
    expect([...counts.keys()].sort((a, b) => a - b)).toEqual([6, 7, 8, 9, 10, 11]);
    for (const n of counts.values()) {
      expect(n / 10_000).toBeGreaterThan(0.15);
      expect(n / 10_000).toBeLessThan(0.185);
    }
  });

  it('takes the end from the first draw (even = left) and the bounce count from the second', () => {
    expect(drawToss(fixed(0, 0))).toEqual({ serving: 'left', bounces: 6 });
    expect(drawToss(fixed(2, 2))).toEqual({ serving: 'left', bounces: 10 });
    expect(drawToss(fixed(1, 0))).toEqual({ serving: 'right', bounces: 7 });
    expect(drawToss(fixed(3, 5))).toEqual({ serving: 'right', bounces: 11 });
  });

  it('pins the draws the catalog toss stories and e2e/catalog/new-match.spec.ts rely on', () => {
    const random = seededRandom(1);
    expect(drawToss(random)).toEqual({ serving: 'right', bounces: 7 });
    expect(drawToss(random)).toEqual({ serving: 'right', bounces: 11 });
  });
});
