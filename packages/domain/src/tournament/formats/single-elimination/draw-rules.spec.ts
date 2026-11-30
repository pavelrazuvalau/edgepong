/**
 * Exact draw rules (Task 19, ITTF audit #2 and #3): byes as evenly as possible on every level
 * (Reg 3.6.1.2), separation by key over halves, then quarters (Reg 3.6.3.3–4 by analogy, TR-6),
 * whenever a draw keeping them exists. Small brackets are checked against an exhaustive oracle.
 */
import { describe, expect, it } from 'vitest';
import { seededRandom, type RandomSource } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { bracketSize, drawBracket } from './draw.js';

type Draw = readonly (EntryId | null)[];

const entries = (n: number, keys?: readonly (string | undefined)[]): SeededEntry[] =>
  Array.from({ length: n }, (_, i): SeededEntry => {
    const key = keys?.[i];
    const e: SeededEntry = { entryId: `e${i + 1}` as EntryId, seed: i + 1 };
    return key === undefined ? e : { ...e, separationKey: key };
  });

/** Group keys g1..gG, `perGroup` qualifiers: winners first (seeds 1..G), then runners-up, … */
const groupEntries = (groups: number, perGroup: number): SeededEntry[] =>
  entries(
    groups * perGroup,
    Array.from({ length: groups * perGroup }, (_, i) => `g${(i % groups) + 1}`),
  );

const zone = (p: number, size: number, parts: number): number =>
  Math.floor((p - 1) / (size / parts));
const log2 = (x: number): number => Math.round(Math.log2(x));
/** Every count within floor/ceil of total / parts. */
const even = (counts: readonly number[], total: number): boolean =>
  counts.every(
    (c) => c >= Math.floor(total / counts.length) && c <= Math.ceil(total / counts.length),
  );

/** Bye count per zone when the draw is cut into `parts`. */
const byesPer = (draw: Draw, parts: number): number[] => {
  const out = Array.from({ length: parts }, () => 0);
  draw.forEach((c, i) => {
    if (c === null)
      out[zone(i + 1, draw.length, parts)] = (out[zone(i + 1, draw.length, parts)] ?? 0) + 1;
  });
  return out;
};

/** Bye levels: halves, quarters, … down to zones of 4 places (a pair holds at most one bye). */
const byeLevels = (size: number): number[] =>
  Array.from({ length: Math.max(0, log2(size) - 2) }, (_, i) => i + 1);

const byesEvenAt = (draw: Draw, d: number): boolean => {
  const per = byesPer(draw, 2 ** d);
  return even(
    per,
    per.reduce((s, c) => s + c, 0),
  );
};

/** Places (1-based) of each key's entries, in seed order. */
function keyPlaces(draw: Draw, list: readonly SeededEntry[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const e of [...list].sort((x, y) => x.seed - y.seed)) {
    if (e.separationKey === undefined) continue;
    out.set(e.separationKey, [...(out.get(e.separationKey) ?? []), draw.indexOf(e.entryId) + 1]);
  }
  return out;
}

/** Halves: 1st and 2nd of a key in different halves; all of a key split evenly. */
function halvesSeparated(places: readonly number[], size: number): boolean {
  const halves = places.map((p) => zone(p, size, 2));
  const per = [0, 1].map((h) => halves.filter((x) => x === h).length);
  return (places.length < 2 || halves[0] !== halves[1]) && even(per, places.length);
}

/** Quarters: 1st–4th of a key in different quarters; all of a key split evenly. */
function quartersSeparated(places: readonly number[], size: number): boolean {
  if (size < 4) return true;
  const quarters = places.map((p) => zone(p, size, 4));
  const per = [0, 1, 2, 3].map((q) => quarters.filter((x) => x === q).length);
  return (
    new Set(quarters.slice(0, 4)).size === Math.min(4, places.length) && even(per, places.length)
  );
}

interface Rule {
  name: string;
  holds: (draw: Draw, list: readonly SeededEntry[]) => boolean;
  /** Already broken by a partial draw (places of each key's placed entries, bye places)? */
  broken: (
    size: number,
    placed: ReadonlyMap<string, readonly number[]>,
    totals: ReadonlyMap<string, number>,
    byes: readonly number[],
    byeTotal: number,
  ) => boolean;
}

/** Some zone of `parts` holds more than ceil(total / parts) of `places`. */
const over = (places: readonly number[], size: number, parts: number, total: number): boolean => {
  const per = Array.from({ length: parts }, () => 0);
  for (const p of places) per[zone(p, size, parts)] = (per[zone(p, size, parts)] ?? 0) + 1;
  return per.some((c) => c > Math.ceil(total / parts));
};

/** The rules in priority order: separation (halves, quarters), then bye levels. */
function rulesFor(size: number): Rule[] {
  const keyRule =
    (check: (ps: readonly number[], size: number) => boolean): Rule['holds'] =>
    (draw, list) =>
      [...keyPlaces(draw, list).values()].every((ps) => check(ps, draw.length));
  const keysBroken =
    (parts: number, prefix: number): Rule['broken'] =>
    (sz, placed, totals) =>
      [...placed].some(([key, ps]) => {
        const first = ps.slice(0, prefix).map((p) => zone(p, sz, parts));
        return new Set(first).size < first.length || over(ps, sz, parts, totals.get(key) ?? 0);
      });
  return [
    { name: 'halves', holds: keyRule(halvesSeparated), broken: keysBroken(2, 2) },
    {
      name: 'quarters',
      holds: keyRule(quartersSeparated),
      broken: (sz, placed, totals, byes, b) =>
        sz >= 4 && keysBroken(4, 4)(sz, placed, totals, byes, b),
    },
    ...byeLevels(size).map((d) => ({
      name: `byes/${2 ** d}`,
      holds: (draw: Draw) => byesEvenAt(draw, d),
      broken: (sz: number, _p: unknown, _t: unknown, byes: readonly number[], b: number) =>
        over(byes, sz, 2 ** d, b),
    })),
  ];
}

const partnerOf = (p: number): number => (p % 2 === 1 ? p + 1 : p - 1);

/** Reg 3.6.2.3 places of the tier holding `rank` (≥ 3), written independently of draw.ts. */
function tier(rank: number, size: number): number[] {
  const parts = 2 ** Math.ceil(Math.log2(rank) - 1);
  const unit = size / parts;
  const out: number[] = [];
  for (let z = 0; z < parts; z += 1) out.push(z % 2 === 0 ? (z + 1) * unit : z * unit + 1);
  return out;
}

/**
 * Exhaustive oracle (≤ 16 places): is there a draw with ranks 1/2 fixed, byes against ranks
 * 1..b, a first-of-its-key (or keyless) entry on a free tier place whenever one is free, and
 * every rule in `rules` kept? Plain enumeration in seed order, cut only where a rule is already
 * broken, memoised on the occupied places and each key's placed quarters.
 */
function exists(list: readonly SeededEntry[], rules: readonly Rule[]): boolean {
  const sorted = [...list].sort((x, y) => x.seed - y.seed);
  const size = bracketSize(sorted.length);
  const byeTotal = size - sorted.length;
  const totals = new Map<string, number>();
  for (const e of sorted) {
    if (e.separationKey !== undefined)
      totals.set(e.separationKey, (totals.get(e.separationKey) ?? 0) + 1);
  }
  const cells: (EntryId | null | undefined)[] = Array.from({ length: size }, () => undefined);
  const placed = new Map<string, number[]>();
  const byes: number[] = [];
  const seen = new Set<string>();
  const go = (i: number): boolean => {
    if (rules.some((r) => r.broken(size, placed, totals, byes, byeTotal))) return false;
    if (i === sorted.length)
      return rules.every((r) =>
        r.holds(
          cells.map((c) => c ?? null),
          sorted,
        ),
      );
    const e = sorted[i] as SeededEntry;
    const memo = `${cells.map((c) => (c === undefined ? '.' : c === null ? '-' : 'x')).join('')}|${[
      ...placed,
    ]
      .map(([k, ps]) => `${k}:${ps.map((p) => zone(p, size, Math.min(4, size))).join(',')}`)
      .join(';')}`;
    if (seen.has(memo)) return false;
    const fits = (p: number): boolean =>
      cells[p - 1] === undefined && (i >= byeTotal || cells[partnerOf(p) - 1] === undefined);
    const all = Array.from({ length: size }, (_, j) => j + 1).filter(fits);
    const key = e.separationKey;
    const fresh = key === undefined || !placed.has(key);
    const tierFree = i < 2 ? [] : tier(i + 1, size).filter(fits);
    const options =
      i === 0 ? [1] : i === 1 ? [size] : fresh && tierFree.length > 0 ? tierFree : all;
    for (const p of options) {
      cells[p - 1] = e.entryId;
      if (i < byeTotal) {
        cells[partnerOf(p) - 1] = null;
        byes.push(partnerOf(p));
      }
      if (key !== undefined) placed.set(key, [...(placed.get(key) ?? []), p]);
      const found = go(i + 1);
      if (key !== undefined) {
        const ps = (placed.get(key) ?? []).slice(0, -1);
        if (ps.length === 0) placed.delete(key);
        else placed.set(key, ps);
      }
      cells[p - 1] = undefined;
      if (i < byeTotal) {
        cells[partnerOf(p) - 1] = undefined;
        byes.pop();
      }
      if (found) return true;
    }
    seen.add(memo);
    return false;
  };
  return go(0);
}

/** The rules a compliant draw must keep: greedily, in priority order, those that can be kept. */
function achievable(list: readonly SeededEntry[]): Rule[] {
  const rules = rulesFor(bracketSize(list.length));
  if (exists(list, rules)) return rules;
  return rules.reduce<Rule[]>(
    (kept, rule) => (exists(list, [...kept, rule]) ? [...kept, rule] : kept),
    [],
  );
}

describe('drawBracket: byes as evenly as possible on every level (Reg 3.6.1.2)', () => {
  it('audit reproducer: 10 entries, lot byes/10/0 → byes 3:3 between the halves', () => {
    const draw = drawBracket(entries(10), seededRandom('byes/10/0'));
    expect(byesPer(draw, 2)).toEqual([3, 3]);
  });

  const sizes = [10, 18, 22, 26, ...Array.from({ length: 25 }, (_, i) => 34 + i)];
  it.each(sizes)('%i keyless entries over 50 lots: halves, quarters, eighths, … even', (n) => {
    const size = bracketSize(n);
    for (let s = 0; s < 50; s += 1) {
      const draw = drawBracket(entries(n), seededRandom(`byes/${n}/${s}`));
      for (const d of byeLevels(size)) {
        expect(
          byesEvenAt(draw, d),
          `n ${n}, lot ${s}, level ${2 ** d}: ${byesPer(draw, 2 ** d).join()}`,
        ).toBe(true);
      }
    }
  });
});

describe('drawBracket: exact separation (TR-6, Reg 3.6.3.3–4)', () => {
  it('audit reproducer: 3 groups × 3, lot t3/3/3/0 → every group in three different quarters', () => {
    const list = groupEntries(3, 3);
    const draw = drawBracket(list, seededRandom('t3/3/3/0'));
    for (const ps of keyPlaces(draw, list).values()) {
      expect(new Set(ps.map((p) => zone(p, 16, 4))).size).toBe(3);
    }
  });

  /** Every group in different halves (1st/2nd) and quarters (1st–4th), all evenly spread. */
  const separatedOver = (g: number, q: number, lots: number): void => {
    const list = groupEntries(g, q);
    const size = bracketSize(list.length);
    for (let s = 0; s < lots; s += 1) {
      const draw = drawBracket(list, seededRandom(`q/${g}/${q}/${s}`));
      for (const [key, ps] of keyPlaces(draw, list)) {
        expect(halvesSeparated(ps, size), `lot ${s}, ${key} halves: ${ps.join()}`).toBe(true);
        expect(quartersSeparated(ps, size), `lot ${s}, ${key} quarters: ${ps.join()}`).toBe(true);
      }
    }
  };

  it.each([
    [2, 3],
    [2, 4],
    [3, 3],
    [3, 4],
    [4, 3],
    [4, 4],
  ])('%i groups × top %i over 200 lots: halves and quarters separated', (g, q) => {
    separatedOver(g, q, 200);
  });

  const larger = Array.from({ length: 12 }, (_, i) => i + 5).flatMap((g) =>
    [3, 4].map((q): [number, number] => [g, q]),
  );
  it.each(larger)('%i groups × top %i over 30 lots: halves and quarters separated', (g, q) => {
    separatedOver(g, q, 30);
  });

  it(
    'keeps every rule the oracle can keep: random keys with byes, brackets up to 16',
    { timeout: 60_000 },
    () => {
      const lot = seededRandom('oracle-fuzz');
      for (let t = 0; t < 300; t += 1) {
        const n = 3 + lot.nextInt(14);
        const keyCount = 1 + lot.nextInt(Math.max(1, Math.floor(n / 2)));
        const keys = Array.from({ length: n }, () =>
          lot.nextInt(4) === 0 ? undefined : `k${lot.nextInt(keyCount)}`,
        );
        const list = entries(n, keys);
        const draw = drawBracket(list, seededRandom(`of${t}`));
        for (const rule of achievable(list)) {
          expect(rule.holds(draw, list), `case ${t} [${keys.join(',')}]: ${rule.name}`).toBe(true);
        }
      }
    },
  );
});

describe('drawBracket: a search out of budget proves nothing', () => {
  it.each([
    ['f576', 'k2,k0,k0,k1,k3,k4,k0,k1,k1,k3,k3,k2,k0,k3,k1,k1,k1,k2'],
    ['f860', 'k4,k5,k6,k6,k8,k5,k7,k8,k2,k8,k2,k2,k2,k8,k3,k2,k3,k0,k5,k5,k2'],
  ])('lot %s, keys %s: halves kept (a draw keeping them exists)', (lot, keys) => {
    const list = entries(keys.split(',').length, keys.split(','));
    const draw = drawBracket(list, seededRandom(lot));
    for (const [key, ps] of keyPlaces(draw, list)) {
      expect(halvesSeparated(ps, draw.length), `${key}: ${ps.join()}`).toBe(true);
    }
  });
});

describe('drawBracket: relaxing rules no draw can keep', () => {
  it('keeps halves when no draw keeps quarters too (k0 ×6 of 9, byes against 1–7)', () => {
    // Ranks 1, 2, 5, 7 must take four quarters; seven holders leave one pair, so k0's 8th and
    // 9th share it — the final quarter spread (2, 2, 1, 1) is out of reach, the halves are not.
    const keys = ['k0', 'k0', undefined, undefined, 'k0', undefined, 'k0', 'k0', 'k0'];
    const list = entries(9, keys);
    expect(achievable(list).map((r) => r.name)).toEqual(['halves', 'byes/2', 'byes/4']);
    for (let s = 0; s < 20; s += 1) {
      const draw = drawBracket(list, seededRandom(`relax/${s}`));
      expect([...draw].filter((c) => c !== null)).toHaveLength(9);
      const ps = keyPlaces(draw, list).get('k0') as number[];
      expect(halvesSeparated(ps, 16), `lot ${s}: ${ps.join()}`).toBe(true);
      expect(byesEvenAt(draw, 1) && byesEvenAt(draw, 2), `lot ${s}`).toBe(true);
    }
  });
});

describe('drawBracket: search effort (deterministic loop count)', () => {
  /** Counts lots drawn: one per placement attempt, so the count bounds the search work. */
  const counting = (seed: string): RandomSource & { calls: number } => {
    const inner = seededRandom(seed);
    const r = {
      calls: 0,
      nextInt: (max: number): number => {
        r.calls += 1;
        return inner.nextInt(max);
      },
    };
    return r;
  };

  it.each([
    ['32 groups × 3 (96 keyed, 32 byes)', groupEntries(32, 3)],
    ['22 groups × 3 (66 keyed, 62 byes)', groupEntries(22, 3)],
    [
      '16 groups × 4 + 36 keyless (64 keyed)',
      entries(100, [
        ...groupEntries(16, 4).map((e) => e.separationKey),
        ...Array.from({ length: 36 }, () => undefined),
      ]),
    ],
  ])('128-draw, %s: at most 4 attempts per entry over 20 lots', (_, list) => {
    for (let s = 0; s < 20; s += 1) {
      const random = counting(`perf/${s}`);
      drawBracket(list, random);
      expect(random.calls, `lot ${s}`).toBeLessThanOrEqual(4 * list.length);
    }
  });
});
