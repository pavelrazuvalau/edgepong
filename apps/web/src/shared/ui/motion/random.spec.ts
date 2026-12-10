import { afterEach, describe, expect, it, vi } from 'vitest';
import { cryptoRandom, seededRandom } from './random';

const take = (n: number, seed: number): number[] => {
  const r = seededRandom(seed);
  return Array.from({ length: n }, () => r.nextUint32());
};

describe('random sources', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('seededRandom is deterministic', () => {
    expect(take(5, 42)).toEqual(take(5, 42));
    expect(take(5, 42)).not.toEqual(take(5, 43));
  });

  it('seededRandom is mulberry32 (known vector)', () => {
    // mulberry32(1): first outputs of the reference implementation.
    expect(take(3, 1)).toEqual([2693262067, 11749833, 2265367787]);
  });

  it('seededRandom yields unsigned 32-bit integers', () => {
    for (const v of take(100, 7)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(2 ** 32);
    }
  });

  it('cryptoRandom uses crypto.getRandomValues with a Uint32Array', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(((
      arr: Uint32Array,
    ) => {
      arr[0] = 123456789;
      return arr;
    }) as typeof crypto.getRandomValues);
    expect(cryptoRandom().nextUint32()).toBe(123456789);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toBeInstanceOf(Uint32Array);
  });
});
