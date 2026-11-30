import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { bracketSize, drawBracket } from './draw.js';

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
    const draw = drawBracket(entries(8), seededRandom(seed));
    expect(draw).toHaveLength(8);
    expect(pos(draw, 'e1')).toBe(1);
    expect(pos(draw, 'e2')).toBe(8);
    expect([pos(draw, 'e3'), pos(draw, 'e4')].sort()).toEqual([4, 5]);
    expect(['e5', 'e6', 'e7', 'e8'].map((e) => pos(draw, e)).sort()).toEqual([2, 3, 6, 7]);
  });

  it('16 seeds: 5–8 at quarter places, 9–16 at eighth places', () => {
    for (const seed of SEEDS) {
      const draw = drawBracket(entries(16), seededRandom(seed));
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
    const draws = new Set(SEEDS.map((s) => drawBracket(entries(8), seededRandom(s)).join(',')));
    expect(draws.size).toBeGreaterThan(1);
  });

  it('is deterministic for one random seed', () => {
    expect(drawBracket(entries(12), seededRandom('d'))).toEqual(
      drawBracket(entries(12), seededRandom('d')),
    );
  });

  it('orders by seed, not by list order, and accepts gaps in seed numbers', () => {
    const list: SeededEntry[] = [
      { entryId: 'b' as EntryId, seed: 20 },
      { entryId: 'a' as EntryId, seed: 10 },
    ];
    expect(drawBracket(list, seededRandom('o'))).toEqual(['a', 'b']);
  });
});

describe('drawBracket: byes (Reg 3.6.1.2)', () => {
  it.each(SEEDS)('6 entries, seed %s: byes against seeds 1 and 2', (seed) => {
    const draw = drawBracket(entries(6), seededRandom(seed));
    expect(draw).toHaveLength(8);
    expect(draw[1]).toBeNull();
    expect(draw[6]).toBeNull();
    expect(draw.filter((c) => c === null)).toHaveLength(2);
  });

  it.each(SEEDS)('5 entries, seed %s: byes against seeds 1, 2 and 3', (seed) => {
    const draw = drawBracket(entries(5), seededRandom(seed));
    expect(draw.filter((c) => c === null)).toHaveLength(3);
    for (const e of ['e1', 'e2', 'e3']) expect(draw[partner(pos(draw, e)) - 1]).toBeNull();
  });

  it.each(SEEDS)('12 entries, seed %s: byes against seeds 1–4 in a 16-draw', (seed) => {
    const draw = drawBracket(entries(12), seededRandom(seed));
    expect(draw).toHaveLength(16);
    expect(draw.filter((c) => c === null)).toHaveLength(4);
    for (const e of ['e1', 'e2', 'e3', 'e4']) expect(draw[partner(pos(draw, e)) - 1]).toBeNull();
  });

  it('keeps the bye of a separated seed', () => {
    for (const seed of SEEDS) {
      // e3 shares e1's key: drawn into the second half, still against a bye.
      const draw = drawBracket(entries(5, ['k', 'm', 'k']), seededRandom(seed));
      expect(zone(pos(draw, 'e3'), 8, 2)).toBe(1);
      expect(draw[partner(pos(draw, 'e3')) - 1]).toBeNull();
    }
  });
});

describe('drawBracket: separation (TR-6, Reg 3.6.3.3)', () => {
  it.each(SEEDS)('3 groups × 2 in an 8-draw, seed %s: runner-up in the other half', (seed) => {
    const list = groupEntries(3, 2);
    const draw = drawBracket(list, seededRandom(seed));
    for (let g = 1; g <= 3; g += 1) {
      expect(zone(pos(draw, `e${g}`), 8, 2)).not.toBe(zone(pos(draw, `e${g + 3}`), 8, 2));
    }
  });

  it.each(SEEDS)('6 groups × 2 in a 16-draw, seed %s: runner-up in the other half', (seed) => {
    const draw = drawBracket(groupEntries(6, 2), seededRandom(seed));
    expect(draw.filter((c) => c === null)).toHaveLength(4);
    for (let g = 1; g <= 6; g += 1) {
      expect(zone(pos(draw, `e${g}`), 16, 2)).not.toBe(zone(pos(draw, `e${g + 6}`), 16, 2));
    }
  });

  it.each(SEEDS)(
    '4 groups × 3 in a 16-draw, seed %s: third in a quarter free of its key when one was left',
    (seed) => {
      const draw = drawBracket(groupEntries(4, 3), seededRandom(seed));
      const seedAt = (p: number): number => Number(draw[p - 1]?.slice(1) ?? 0); // bye = 0
      for (let g = 1; g <= 4; g += 1) {
        const [first, second, third] = [g, g + 4, g + 8].map((s) => pos(draw, `e${s}`)) as [
          number,
          number,
          number,
        ];
        expect(zone(first, 16, 2)).not.toBe(zone(second, 16, 2));
        const held = [zone(first, 16, 4), zone(second, 16, 4)];
        if (held.includes(zone(third, 16, 4))) {
          // Fallback (step 6): every place in the other quarters went to a better seed or a bye.
          const others = Array.from({ length: 16 }, (_, i) => i + 1).filter(
            (p) => !held.includes(zone(p, 16, 4)),
          );
          for (const p of others) expect(seedAt(p)).toBeLessThan(g + 8);
        }
      }
    },
  );

  it('keeps seed 1 and seed 2 fixed even when they share a key', () => {
    const draw = drawBracket(entries(4, ['k', 'k', 'k', 'k']), seededRandom('k'));
    expect(pos(draw, 'e1')).toBe(1);
    expect(pos(draw, 'e2')).toBe(4);
  });

  it('places the second entry of a key outside its tier when the tier half is taken', () => {
    // e3 is in tier {4,5}; sharing e1's key it must go to the second half, so never 4.
    for (const seed of SEEDS) {
      const draw = drawBracket(entries(8, ['k', 'm', 'k']), seededRandom(seed));
      expect(zone(pos(draw, 'e3'), 8, 2)).toBe(1);
    }
  });

  it('a repeat key leaves its tier: 2nd in the other half, 3rd in a quarter the key does not hold', () => {
    for (const seed of SEEDS) {
      // e3 and e4 both belong to tier {4,5}; sharing e1's key, separation places them.
      const draw = drawBracket(entries(8, ['k', 'm', 'k', 'k']), seededRandom(seed));
      const [p1, p3, p4] = ['e1', 'e3', 'e4'].map((e) => pos(draw, e)) as [number, number, number];
      expect(zone(p3, 8, 2)).toBe(1);
      expect([zone(p1, 8, 4), zone(p3, 8, 4)]).not.toContain(zone(p4, 8, 4));
    }
  });

  it('fills every place when a key cannot be avoided', () => {
    // Four entries of one key in a 4-draw: the 3rd and 4th cannot avoid the key.
    const draw = drawBracket(entries(4, ['k', 'k', 'k', 'k']), seededRandom('f'));
    expect([...draw].sort()).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  /** Every key split as evenly as possible between the halves (Reg 3.6.3.3). */
  const halvesBalanced = (draw: readonly (EntryId | null)[], list: readonly SeededEntry[]) => {
    const size = draw.length;
    const count = new Map<string, [number, number]>();
    for (const e of list) {
      if (e.separationKey === undefined) continue;
      const [x, y] = count.get(e.separationKey) ?? [0, 0];
      const top = zone(pos(draw, e.entryId), size, 2) === 0;
      count.set(e.separationKey, top ? [x + 1, y] : [x, y + 1]);
    }
    return [...count.values()].every(([x, y]) => Math.abs(x - y) <= 1);
  };

  it('looks ahead so a later 2nd entry of a key still finds the other half (reproducer b1)', () => {
    const list = entries(8, ['K', 'X', 'K', 'K', 'Y', 'L', 'Z', 'L']);
    const draw = drawBracket(list, seededRandom('b1'));
    expect(zone(pos(draw, 'e6'), 8, 2)).not.toBe(zone(pos(draw, 'e8'), 8, 2));
    expect(halvesBalanced(draw, list)).toBe(true);
  });

  it.each([
    ['K,X,K,K,Y,L,Z,L in 8', ['K', 'X', 'K', 'K', 'Y', 'L', 'Z', 'L']],
    ['A,B,A,B,C,D,C,E,…,D in 16', 'A,B,A,B,C,D,C,E,F,G,H,I,J,K,L,D'.split(',')],
    ['K,M,K,N,… with byes in 16', 'K,M,K,N,K,M,a,b,c,d,e,f'.split(',')],
  ])('keeps every key balanced between halves over 250 seeds: %s', (_, keys) => {
    const list = entries(keys.length, keys);
    for (let i = 0; i < 250; i += 1) {
      const draw = drawBracket(list, seededRandom(`h${i}`));
      expect(halvesBalanced(draw, list), `seed h${i}`).toBe(true);
    }
  });
  it.each([18, 19])(
    '%i groups × 2 in a 64-draw (many byes): every group split between halves over 100 seeds',
    (groups) => {
      const list = groupEntries(groups, 2);
      for (let i = 0; i < 100; i += 1) {
        expect(halvesBalanced(drawBracket(list, seededRandom(`g${i}`)), list), `seed g${i}`).toBe(
          true,
        );
      }
    },
  );

  it.each(Array.from({ length: 31 }, (_, i) => i + 2))(
    '%i groups × 2: every group split between halves over 100 seeds',
    (groups) => {
      const list = groupEntries(groups, 2);
      for (let i = 0; i < 100; i += 1) {
        const draw = drawBracket(list, seededRandom(`w${groups}-${i}`));
        expect(halvesBalanced(draw, list), `seed w${groups}-${i}`).toBe(true);
      }
    },
  );
});

describe('drawBracket: bye spread (Reg 3.6.1.2)', () => {
  it('keyless draws spread byes evenly: 20 entries in a 32-draw → 3 byes per quarter', () => {
    for (let i = 0; i < 100; i += 1) {
      const draw = drawBracket(entries(20), seededRandom(`n${i}`));
      const perQuarter = [0, 1, 2, 3].map(
        (q) => draw.filter((c, j) => c === null && zone(j + 1, 32, 4) === q).length,
      );
      expect(perQuarter, `seed n${i}`).toEqual([3, 3, 3, 3]);
    }
  });

  it('a separated bye holder goes to the quarter with the fewest byes', () => {
    const keys = ['k', 'm', 'k', 'n', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let i = 0; i < 200; i += 1) {
      const draw = drawBracket(entries(12, keys), seededRandom(`a${i}`));
      const perQuarter = [0, 1, 2, 3].map(
        (q) => draw.filter((c, j) => c === null && zone(j + 1, 16, 4) === q).length,
      );
      expect(perQuarter, `seed a${i}`).toEqual([1, 1, 1, 1]);
    }
  });
});
