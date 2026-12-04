import { describe, expect, it } from 'vitest';
import { deriveRandom, seededRandom, shuffle } from './random.js';

function draw(r: { nextInt(n: number): number }, n: number, count = 8): number[] {
  return Array.from({ length: count }, () => r.nextInt(n));
}

describe('seededRandom', () => {
  it('matches the reference sequence for "edgepong"', () => {
    expect(draw(seededRandom('edgepong'), 100)).toEqual([59, 86, 19, 33, 65, 95, 25, 62]);
  });

  it('matches the reference sequence for "edgepong/stage-1/draw"', () => {
    expect(draw(seededRandom('edgepong/stage-1/draw'), 100)).toEqual([
      79, 66, 61, 72, 91, 0, 9, 27,
    ]);
  });

  it('is repeatable for the same seed', () => {
    expect(draw(seededRandom('x'), 1000)).toEqual(draw(seededRandom('x'), 1000));
  });

  it('returns 0 for nextInt(1)', () => {
    const r = seededRandom('x');
    expect(draw(r, 1, 20).every((v) => v === 0)).toBe(true);
  });

  it('throws RangeError for non-positive or non-integer bounds', () => {
    const r = seededRandom('x');
    expect(() => r.nextInt(0)).toThrow(RangeError);
    expect(() => r.nextInt(2.5)).toThrow(RangeError);
  });
});

describe('deriveRandom', () => {
  it('equals seededRandom of seed/label', () => {
    expect(draw(deriveRandom('edgepong', 'stage-1/draw'), 100)).toEqual([
      79, 66, 61, 72, 91, 0, 9, 27,
    ]);
  });
});

describe('shuffle', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];

  it('returns a permutation without mutating the input', () => {
    const copy = [...input];
    const out = shuffle(input, seededRandom('s'));
    expect(input).toEqual(copy);
    expect(out).not.toBe(input);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
  });

  it('is deterministic for a seed', () => {
    expect(shuffle(input, seededRandom('s'))).toEqual(shuffle(input, seededRandom('s')));
  });

  it('handles an empty array', () => {
    expect(shuffle([], seededRandom('s'))).toEqual([]);
  });
});
