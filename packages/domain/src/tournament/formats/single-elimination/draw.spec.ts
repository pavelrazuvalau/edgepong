import { describe, expect, it, vi } from 'vitest';
import { seededRandom } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { bracketSize, drawBracket } from './draw.js';

// Seeded property runs (up to 100 draws per test) take 1–3 s on a CI runner under coverage, near
// Vitest's 5 s default; the work is deterministic, so only the ceiling is raised.
vi.setConfig({ testTimeout: 30_000 });

const entries = (n: number, keys?: readonly string[]): SeededEntry[] =>
  Array.from({ length: n }, (_, i): SeededEntry => {
    const key = keys?.[i];
    const e: SeededEntry = { entryId: `e${i + 1}` as EntryId, seed: i + 1 };
    return key === undefined ? e : { ...e, separationKey: key };
  });

const SEEDS = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 'x', 'y'];

/** 1-based position of an entry in the draw. */
const pos = (draw: readonly (EntryId | null)[], id: string): number =>
  draw.indexOf(id as EntryId) + 1;
const partner = (p: number): number => (p % 2 === 1 ? p + 1 : p - 1);
const zone = (p: number, size: number, parts: number): number =>
  Math.floor((p - 1) / (size / parts));

/** Group keys g1..gG, `perGroup` qualifiers: winners first (seeds 1..G), then runners-up, … */
function groupEntries(groups: number, perGroup: number): SeededEntry[] {
  const keys = Array.from({ length: groups * perGroup }, (_, i) => `g${(i % groups) + 1}`);
  return entries(groups * perGroup, keys);
}

describe('bracketSize', () => {
  it.each([
    [1, 2],
    [2, 2],
    [3, 4],
    [5, 8],
    [8, 8],
    [12, 16],
    [17, 32],
  ])('%i entries → %i places', (n, size) => {
    expect(bracketSize(n)).toBe(size);
  });
});

describe('drawBracket: seed tiers (Reg 3.6.2.3)', () => {
  it.each(SEEDS)('8 seeds, seed %s: 1 top, 2 bottom, 3–4 at 4/5, 5–8 at 2/3/6/7', (seed) => {
    const draw = drawBracket(entries(8), seededRandom(seed)).draw;
    expect(draw).toHaveLength(8);
    expect(pos(draw, 'e1')).toBe(1);
    expect(pos(draw, 'e2')).toBe(8);
    expect([pos(draw, 'e3'), pos(draw, 'e4')].sort()).toEqual([4, 5]);
    expect(['e5', 'e6', 'e7', 'e8'].map((e) => pos(draw, e)).sort()).toEqual([2, 3, 6, 7]);
  });

  it('16 seeds: 5–8 at quarter places, 9–16 at eighth places', () => {
    for (const seed of SEEDS) {
      const draw = drawBracket(entries(16), seededRandom(seed)).draw;
      const places = (from: number, to: number): number[] =>
        Array.from({ length: to - from + 1 }, (_, i) => pos(draw, `e${from + i}`)).sort(
          (x, y) => x - y,
        );
      expect(places(1, 1)).toEqual([1]);
      expect(places(2, 2)).toEqual([16]);
      expect(places(3, 4)).toEqual([8, 9]);
      expect(places(5, 8)).toEqual([4, 5, 12, 13]);
      expect(places(9, 16)).toEqual([2, 3, 6, 7, 10, 11, 14, 15]);
    }
  });

  it('draws tier places by lot: different seeds give different draws', () => {
    const draws = new Set(
      SEEDS.map((s) => drawBracket(entries(8), seededRandom(s)).draw.join(',')),
    );
    expect(draws.size).toBeGreaterThan(1);
  });

  it('is deterministic for one random seed', () => {
    expect(drawBracket(entries(12), seededRandom('d')).draw).toEqual(
      drawBracket(entries(12), seededRandom('d')).draw,
    );
  });

  it('orders by seed, not by list order, and accepts gaps in seed numbers', () => {
    const list: SeededEntry[] = [
      { entryId: 'b' as EntryId, seed: 20 },
      { entryId: 'a' as EntryId, seed: 10 },
    ];
    expect(drawBracket(list, seededRandom('o')).draw).toEqual(['a', 'b']);
  });
});

describe('drawBracket: byes (Reg 3.6.1.2)', () => {
  it.each(SEEDS)('6 entries, seed %s: byes against seeds 1 and 2', (seed) => {
    const draw = drawBracket(entries(6), seededRandom(seed)).draw;
    expect(draw).toHaveLength(8);
    expect(draw[1]).toBeNull();
    expect(draw[6]).toBeNull();
    expect(draw.filter((c) => c === null)).toHaveLength(2);
  });

  it.each(SEEDS)('5 entries, seed %s: byes against seeds 1, 2 and 3', (seed) => {
    const draw = drawBracket(entries(5), seededRandom(seed)).draw;
    expect(draw.filter((c) => c === null)).toHaveLength(3);
    for (const e of ['e1', 'e2', 'e3']) expect(draw[partner(pos(draw, e)) - 1]).toBeNull();
  });

  it.each(SEEDS)('12 entries, seed %s: byes against seeds 1–4 in a 16-draw', (seed) => {
    const draw = drawBracket(entries(12), seededRandom(seed)).draw;
    expect(draw).toHaveLength(16);
    expect(draw.filter((c) => c === null)).toHaveLength(4);
    for (const e of ['e1', 'e2', 'e3', 'e4']) expect(draw[partner(pos(draw, e)) - 1]).toBeNull();
  });

  it('keeps the bye of a separated seed', () => {
    for (const seed of SEEDS) {
      // e3 shares e1's key: drawn into the second half, still against a bye.
      const draw = drawBracket(entries(5, ['k', 'm', 'k']), seededRandom(seed)).draw;
      expect(zone(pos(draw, 'e3'), 8, 2)).toBe(1);
      expect(draw[partner(pos(draw, 'e3')) - 1]).toBeNull();
    }
  });
});

describe('drawBracket: separation (TR-6, Reg 3.6.3.3)', () => {
  it.each(SEEDS)('3 groups × 2 in an 8-draw, seed %s: runner-up in the other half', (seed) => {
    const list = groupEntries(3, 2);
    const draw = drawBracket(list, seededRandom(seed)).draw;
    for (let g = 1; g <= 3; g += 1) {
      expect(zone(pos(draw, `e${g}`), 8, 2)).not.toBe(zone(pos(draw, `e${g + 3}`), 8, 2));
    }
  });

  it.each(SEEDS)('6 groups × 2 in a 16-draw, seed %s: runner-up in the other half', (seed) => {
    const draw = drawBracket(groupEntries(6, 2), seededRandom(seed)).draw;
    expect(draw.filter((c) => c === null)).toHaveLength(4);
    for (let g = 1; g <= 6; g += 1) {
      expect(zone(pos(draw, `e${g}`), 16, 2)).not.toBe(zone(pos(draw, `e${g + 6}`), 16, 2));
    }
  });

  it.each(SEEDS)(
    '4 groups × 3 in a 16-draw, seed %s: third in a quarter its group does not hold',
    (seed) => {
      const draw = drawBracket(groupEntries(4, 3), seededRandom(seed)).draw;
      for (let g = 1; g <= 4; g += 1) {
        const [first, second, third] = [g, g + 4, g + 8].map((s) => pos(draw, `e${s}`)) as [
          number,
          number,
          number,
        ];
        expect(zone(first, 16, 2)).not.toBe(zone(second, 16, 2));
        expect([zone(first, 16, 4), zone(second, 16, 4)]).not.toContain(zone(third, 16, 4));
      }
    },
  );

  it('keeps seed 1 and seed 2 fixed even when they share a key', () => {
    const draw = drawBracket(entries(4, ['k', 'k', 'k', 'k']), seededRandom('k')).draw;
    expect(pos(draw, 'e1')).toBe(1);
    expect(pos(draw, 'e2')).toBe(4);
  });

  it('separation chooses the tier place: the second entry of a key takes the one in the other half', () => {
    // e3 is in tier {4,5}; sharing e1's key it takes 5, in the second half (Reg 3.6.3.3).
    for (const seed of SEEDS) {
      const draw = drawBracket(entries(8, ['k', 'm', 'k']), seededRandom(seed)).draw;
      expect(pos(draw, 'e3')).toBe(5);
    }
  });

  it('a repeat key stays on its tier: 2nd in the other half, 3rd in a quarter the key does not hold', () => {
    for (const seed of SEEDS) {
      // e3 and e4 share tier {4,5} and e1's key: e3 (2nd) on 5, e4 (3rd) on 4, quarter 2.
      const draw = drawBracket(entries(8, ['k', 'm', 'k', 'k']), seededRandom(seed)).draw;
      expect([pos(draw, 'e3'), pos(draw, 'e4')]).toEqual([5, 4]);
    }
  });

  it('fills every place when a key cannot be avoided', () => {
    // Four entries of one key in a 4-draw: the 3rd and 4th cannot avoid the key.
    const draw = drawBracket(entries(4, ['k', 'k', 'k', 'k']), seededRandom('f')).draw;
    expect([...draw].sort()).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  /** The 1st and 2nd entry of every key in different halves (Reg 3.6.3.3). */
  const firstTwoSplit = (draw: readonly (EntryId | null)[], list: readonly SeededEntry[]) => {
    const size = draw.length;
    const halves = new Map<string, number[]>();
    for (const e of [...list].sort((x, y) => x.seed - y.seed)) {
      if (e.separationKey === undefined) continue;
      const half = zone(pos(draw, e.entryId), size, 2);
      halves.set(e.separationKey, [...(halves.get(e.separationKey) ?? []), half]);
    }
    return [...halves.values()].every((h) => h.length < 2 || h[0] !== h[1]);
  };

  it('looks ahead so a later 2nd entry of a key still finds the other half (reproducer b1)', () => {
    const list = entries(8, ['K', 'X', 'K', 'K', 'Y', 'L', 'Z', 'L']);
    const draw = drawBracket(list, seededRandom('b1')).draw;
    expect(zone(pos(draw, 'e6'), 8, 2)).not.toBe(zone(pos(draw, 'e8'), 8, 2));
    expect(firstTwoSplit(draw, list)).toBe(true);
  });

  it.each([
    ['K,X,K,K,Y,L,Z,L in 8', ['K', 'X', 'K', 'K', 'Y', 'L', 'Z', 'L']],
    ['A,B,A,B,C,D,C,E,…,D in 16', 'A,B,A,B,C,D,C,E,F,G,H,I,J,K,L,D'.split(',')],
    ['K,M,K,N,… with byes in 16', 'K,M,K,N,K,M,a,b,c,d,e,f'.split(',')],
  ])('keeps the 1st and 2nd of every key in different halves over 250 seeds: %s', (_, keys) => {
    const list = entries(keys.length, keys);
    for (let i = 0; i < 250; i += 1) {
      const draw = drawBracket(list, seededRandom(`h${i}`)).draw;
      expect(firstTwoSplit(draw, list), `seed h${i}`).toBe(true);
    }
  });
  it.each([18, 19])(
    '%i groups × 2 in a 64-draw (many byes): every group split between halves over 100 seeds',
    (groups) => {
      const list = groupEntries(groups, 2);
      for (let i = 0; i < 100; i += 1) {
        expect(
          firstTwoSplit(drawBracket(list, seededRandom(`g${i}`)).draw, list),
          `seed g${i}`,
        ).toBe(true);
      }
    },
  );

  it.each(Array.from({ length: 31 }, (_, i) => i + 2))(
    '%i groups × 2: every group split between halves over 100 seeds',
    (groups) => {
      const list = groupEntries(groups, 2);
      for (let i = 0; i < 100; i += 1) {
        const draw = drawBracket(list, seededRandom(`w${groups}-${i}`)).draw;
        expect(firstTwoSplit(draw, list), `seed w${groups}-${i}`).toBe(true);
      }
    },
  );
});

describe('drawBracket: bye spread (Reg 3.6.1.2)', () => {
  it('keyless draws spread byes evenly: 20 entries in a 32-draw → 3 byes per quarter', () => {
    for (let i = 0; i < 100; i += 1) {
      const draw = drawBracket(entries(20), seededRandom(`n${i}`)).draw;
      const perQuarter = [0, 1, 2, 3].map(
        (q) => draw.filter((c, j) => c === null && zone(j + 1, 32, 4) === q).length,
      );
      expect(perQuarter, `seed n${i}`).toEqual([3, 3, 3, 3]);
    }
  });

  it('a separated bye holder goes to the quarter with the fewest byes', () => {
    const keys = ['k', 'm', 'k', 'n', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let i = 0; i < 200; i += 1) {
      const draw = drawBracket(entries(12, keys), seededRandom(`a${i}`)).draw;
      const perQuarter = [0, 1, 2, 3].map(
        (q) => draw.filter((c, j) => c === null && zone(j + 1, 16, 4) === q).length,
      );
      expect(perQuarter, `seed a${i}`).toEqual([1, 1, 1, 1]);
    }
  });
});

describe('drawBracket: search budget guard', () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects a budget of %s as a programming error',
    (budget) => {
      expect(() => drawBracket(entries(8), seededRandom('budget/guard'), budget)).toThrow(
        /budget must be a positive integer/,
      );
    },
  );
});
