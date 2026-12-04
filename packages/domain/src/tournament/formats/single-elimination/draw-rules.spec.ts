/**
 * Exact draw rules (docs/specs/2026-12-01-ittf-compliance-design.md §3): every entry on its Reg 3.6.2.3 seeded place (tier), byes
 * against the top seeds and as evenly as possible on every level (Reg 3.6.1.2), separation by
 * key like association separation (Reg 3.6.3.3–4 by analogy, TR-6): 1st/2nd in different halves,
 * 1st–4th in different quarters, no two entries of a key in one first-round match — whenever a
 * draw keeping them exists. Small brackets are checked against an exhaustive oracle written
 * independently of draw.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import { seededRandom, type RandomSource } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { bracketSize, drawBracket } from './draw.js';

// Seeded property runs (up to 100 draws per test) take 1–3 s on a CI runner under coverage, near
// Vitest's 5 s default; the work is deterministic, so only the ceiling is raised.
vi.setConfig({ testTimeout: 30_000 });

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
const partnerOf = (p: number): number => (p % 2 === 1 ? p + 1 : p - 1);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
/** 1-based place of an entry. */
const pos = (draw: Draw, id: string): number => draw.indexOf(id as EntryId) + 1;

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
    out.set(e.separationKey, [...(out.get(e.separationKey) ?? []), pos(draw, e.entryId)]);
  }
  return out;
}

// ---- Reg 3.6.2.3 tiers, written independently of draw.ts ----

/** Zones of the tier holding `rank` (≥ 3): 2 for ranks 3–4, 4 for 5–8, 8 for 9–16, … */
const tierParts = (rank: number): number => 2 ** Math.ceil(Math.log2(rank) - 1);
/** Bottom place of each odd zone, top place of each even zone. */
const placesOf = (parts: number, size: number): number[] =>
  range(parts).map((z) => (z % 2 === 1 ? (z * size) / parts : ((z - 1) * size) / parts + 1));
const tier = (rank: number, size: number): number[] => placesOf(tierParts(rank), size);

// ---- The rules, checked on a draw replayed in seed order ----

type Separation = 'halves' | 'quarters' | 'firstRound';
interface Rule {
  name: string;
  separation?: Separation;
  byeLevel?: number;
}
const SEPARATION: readonly Rule[] = [
  { name: 'halves', separation: 'halves' },
  { name: 'quarters', separation: 'quarters' },
  { name: 'firstRound', separation: 'firstRound' },
];
const rulesFor = (size: number): Rule[] => [
  ...SEPARATION,
  ...byeLevels(size).map((d) => ({ name: `byes/${2 ** d}`, byeLevel: d })),
];

/** A draw being made in seed order: `cells[p − 1]` = rank index, null = bye, undefined = free. */
interface Making {
  size: number;
  byes: number;
  cells: (number | null | undefined)[];
  /** Key per rank index; a key held by one entry only is dropped (it separates nothing). */
  keys: (string | undefined)[];
  /** 1-based position of each rank index among its key's entries. */
  nth: number[];
}

function making(list: readonly SeededEntry[]): [Making, SeededEntry[]] {
  const sorted = [...list].sort((x, y) => x.seed - y.seed);
  const size = bracketSize(sorted.length);
  const count = new Map<string, number>();
  for (const e of sorted) {
    if (e.separationKey !== undefined)
      count.set(e.separationKey, (count.get(e.separationKey) ?? 0) + 1);
  }
  const keys = sorted.map((e) =>
    e.separationKey !== undefined && (count.get(e.separationKey) ?? 0) > 1
      ? e.separationKey
      : undefined,
  );
  const nth = keys.map((k, i) => keys.slice(0, i + 1).filter((x) => x === k).length);
  const cells = Array.from({ length: size }, (): number | null | undefined => undefined);
  return [{ size, byes: size - sorted.length, cells, keys, nth }, sorted];
}

/** Would rank index i on place p break `rule`, given the ranks before it? */
function breaks(m: Making, i: number, p: number, rule: Separation): boolean {
  const key = m.keys[i];
  if (key === undefined) return false;
  if (rule === 'firstRound') {
    const c = m.cells[partnerOf(p) - 1];
    return typeof c === 'number' && m.keys[c] === key;
  }
  const [parts, first] = rule === 'halves' ? [2, 2] : [4, 4];
  if ((m.nth[i] as number) > first) return false;
  return m.cells.some(
    (c, j) =>
      typeof c === 'number' &&
      m.keys[c] === key &&
      zone(j + 1, m.size, parts) === zone(p, m.size, parts),
  );
}

/**
 * Places rank index i may take before separation filters them (rules 1–2): ranks 1/2 fixed;
 * any other rank its tier's free places, a bye holder only where its partner is free.
 */
function options(m: Making, i: number): number[] {
  if (i === 0) return [1];
  if (i === 1) return [m.size];
  const fits = (p: number): boolean =>
    m.cells[p - 1] === undefined && (i >= m.byes || m.cells[partnerOf(p) - 1] === undefined);
  return tier(i + 1, m.size).filter(fits);
}

function put(m: Making, i: number, p: number): void {
  m.cells[p - 1] = i;
  if (i < m.byes) m.cells[partnerOf(p) - 1] = null;
}

function take(m: Making, i: number, p: number): void {
  m.cells[p - 1] = undefined;
  if (i < m.byes) m.cells[partnerOf(p) - 1] = undefined;
}

const separations = (rules: readonly Rule[]): Separation[] =>
  rules.flatMap((r) => (r.separation === undefined ? [] : [r.separation]));

/** Replays `draw`: true when it obeys rules 1–2 (byes against ranks 1..b, seeded places). */
function seeded(draw: Draw, list: readonly SeededEntry[]): boolean {
  const [m, sorted] = making(list);
  return sorted.every((e, i) => {
    const p = pos(draw, e.entryId);
    const ok = options(m, i).includes(p) && (i >= m.byes || draw[partnerOf(p) - 1] === null);
    put(m, i, p);
    return ok;
  });
}

/** Replays `draw`: does it keep `rule`? */
function holds(draw: Draw, list: readonly SeededEntry[], rule: Rule): boolean {
  if (rule.byeLevel !== undefined) return byesEvenAt(draw, rule.byeLevel);
  const [m, sorted] = making(list);
  return sorted.every((e, i) => {
    const p = pos(draw, e.entryId);
    const ok = !breaks(m, i, p, rule.separation as Separation);
    put(m, i, p);
    return ok;
  });
}

/** Some zone of `parts` holds more than ceil(total / parts) byes. */
function byesOver(m: Making, parts: number): boolean {
  const per = Array.from({ length: parts }, () => 0);
  m.cells.forEach((c, j) => {
    if (c === null) per[zone(j + 1, m.size, parts)] = (per[zone(j + 1, m.size, parts)] ?? 0) + 1;
  });
  return per.some((c) => c > Math.ceil(m.byes / parts));
}

/** What the rest of the draw depends on: free places, keys facing a free place, key quarters. */
function memoOf(m: Making): string {
  const cells = m.cells.map((c, j) => {
    if (c === undefined) return '.';
    if (c === null) return '-';
    const key = m.keys[c];
    return key !== undefined && m.cells[partnerOf(j + 1) - 1] === undefined ? `(${key})` : 'x';
  });
  const quarters = new Map<string, number[]>();
  m.cells.forEach((c, j) => {
    const key = typeof c === 'number' ? m.keys[c] : undefined;
    if (key !== undefined && (m.nth[c as number] as number) <= 4)
      quarters.set(key, [...(quarters.get(key) ?? []), zone(j + 1, m.size, 4)].sort());
  });
  const keyed = [...quarters].map(([k, q]) => `${k}:${q.join()}`).join(';');
  return `${cells.join('')}|${keyed}`;
}

/**
 * Exhaustive oracle (≤ 16 places): is there a draw obeying rules 1–2 (seeded places, byes) that
 * keeps every rule in `rules`? Plain enumeration in seed order, cut only where a rule is already
 * broken, memoised on what the rest of the draw depends on.
 */
function exists(list: readonly SeededEntry[], rules: readonly Rule[]): boolean {
  const [m, sorted] = making(list);
  const active = separations(rules);
  const byeParts = rules.flatMap((r) => (r.byeLevel === undefined ? [] : [2 ** r.byeLevel]));
  const dead = new Set<string>();
  const go = (i: number): boolean => {
    if (byeParts.some((parts) => byesOver(m, parts))) return false;
    if (i === sorted.length) return true;
    const memo = memoOf(m);
    if (dead.has(memo)) return false;
    const places = options(m, i).filter((p) => active.every((r) => !breaks(m, i, p, r)));
    for (const p of places) {
      put(m, i, p);
      const found = go(i + 1);
      take(m, i, p);
      if (found) return true;
    }
    dead.add(memo);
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

const names = (rules: readonly Rule[]): string[] => rules.map((r) => r.name);

/** Every entry's place against its tier: true when each rank ≥ 3 is on a tier place. */
const allOnTier = (draw: Draw, list: readonly SeededEntry[]): boolean =>
  [...list]
    .sort((x, y) => x.seed - y.seed)
    .every((e, i) => i < 2 || tier(i + 1, draw.length).includes(pos(draw, e.entryId)));

describe('drawBracket: byes as evenly as possible on every level (Reg 3.6.1.2)', () => {
  it('audit reproducer: 10 entries, lot byes/10/0 → byes 3:3 between the halves', () => {
    const draw = drawBracket(entries(10), seededRandom('byes/10/0')).draw;
    expect(byesPer(draw, 2)).toEqual([3, 3]);
  });

  const sizes = [10, 18, 22, 26, ...Array.from({ length: 25 }, (_, i) => 34 + i)];
  it.each(sizes)('%i keyless entries over 50 lots: halves, quarters, eighths, … even', (n) => {
    const size = bracketSize(n);
    for (let s = 0; s < 50; s += 1) {
      const draw = drawBracket(entries(n), seededRandom(`byes/${n}/${s}`)).draw;
      for (const d of byeLevels(size)) {
        expect(
          byesEvenAt(draw, d),
          `n ${n}, lot ${s}, level ${2 ** d}: ${byesPer(draw, 2 ** d).join()}`,
        ).toBe(true);
      }
    }
  });
});

describe('drawBracket: every entry keeps its seeded place (Reg 3.6.2.3, compliance spec §3 rule 2)', () => {
  it('audit reproducer: 16-draw, ranks 1 and 3 share a key → rank 3 always on place 9', () => {
    const list = entries(16, ['X', ...range(15).map((r) => (r === 2 ? 'X' : `k${r}`))]);
    for (let s = 0; s < 100; s += 1) {
      const draw = drawBracket(list, seededRandom(`n2/3/${s}`)).draw;
      expect(pos(draw, 'e3'), `lot ${s}`).toBe(9);
      expect(pos(draw, 'e4'), `lot ${s}`).toBe(8);
      expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
    }
  });

  it('audit reproducer: 16-draw, ranks 1 and 5 share a key → rank 5 on place 12 or 13', () => {
    const list = entries(
      16,
      range(16).map((r) => (r === 1 || r === 5 ? 'X' : `k${r}`)),
    );
    const seen = new Set<number>();
    for (let s = 0; s < 100; s += 1) {
      const draw = drawBracket(list, seededRandom(`n2/5/${s}`)).draw;
      seen.add(pos(draw, 'e5'));
      expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
    }
    expect([...seen].sort()).toEqual([12, 13]);
  });

  it('audit reproducer: 8-draw, ranks 1 and 3 share a key → 3 on 5, 4 on 4: they never meet', () => {
    const list = entries(8, ['X', undefined, 'X']);
    for (let s = 0; s < 100; s += 1) {
      const draw = drawBracket(list, seededRandom(`n2/8/${s}`)).draw;
      expect([pos(draw, 'e3'), pos(draw, 'e4')], `lot ${s}`).toEqual([5, 4]);
      expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
    }
  });

  it.each(range(39).map((i) => i + 1))(
    '%i keyless entries over 10 lots: all on their tier',
    (n) => {
      for (let s = 0; s < 10; s += 1) {
        const list = entries(n);
        const draw = drawBracket(list, seededRandom(`tier/${n}/${s}`)).draw;
        expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
      }
    },
  );

  it.each([
    [2, 2],
    [3, 2],
    [4, 2],
    [6, 2],
    [8, 2],
    [3, 3],
    [4, 3],
    [4, 4],
    [8, 4],
    [16, 2],
  ])(
    '%i groups × %i: every qualifier on its tier, 1st/2nd of a group in different halves',
    (g, q) => {
      const list = groupEntries(g, q);
      const size = bracketSize(list.length);
      for (let s = 0; s < 50; s += 1) {
        const draw = drawBracket(list, seededRandom(`gt/${g}/${q}/${s}`)).draw;
        expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
        for (const [key, ps] of keyPlaces(draw, list)) {
          expect(zone(ps[0] as number, size, 2), `lot ${s}, ${key}`).not.toBe(
            zone(ps[1] as number, size, 2),
          );
        }
      }
    },
  );
});

describe('drawBracket: separation like associations (TR-6, Reg 3.6.3.3–4, compliance spec §3 rule 3)', () => {
  /** Rank pairs (1-based) meeting in round 1 whose entries share a key. */
  const sameKeyPairs = (draw: Draw, list: readonly SeededEntry[]): string[] => {
    const keyOf = new Map(list.map((e) => [e.entryId as string, e.separationKey]));
    const out: string[] = [];
    for (let p = 1; p < draw.length; p += 2) {
      const [a, b] = [draw[p - 1], draw[p]];
      if (a === null || b === null || a === undefined || b === undefined) continue;
      const k = keyOf.get(a);
      if (k !== undefined && k === keyOf.get(b)) out.push(`${a}-${b}`);
    }
    return out;
  };

  it('audit reproducer: 8 X + 8 Y in a 16-draw → no same-key pair in round 1', () => {
    const list = entries(
      16,
      range(16).map((r) => (r % 2 === 1 ? 'X' : 'Y')),
    );
    for (let s = 0; s < 100; s += 1) {
      const draw = drawBracket(list, seededRandom(`n3/xy/${s}`)).draw;
      expect(sameKeyPairs(draw, list), `lot ${s}: ${draw.join()}`).toEqual([]);
      expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
    }
  });

  it('audit reproducer: 5 X among 16 (ranks 1, 6, 7, 10, 11) → X never meets X in round 1', () => {
    const xs = new Set([1, 6, 7, 10, 11]);
    const list = entries(
      16,
      range(16).map((r) => (xs.has(r) ? 'X' : undefined)),
    );
    for (let s = 0; s < 100; s += 1) {
      const draw = drawBracket(list, seededRandom(`n3/x5/${s}`)).draw;
      expect(sameKeyPairs(draw, list), `lot ${s}: ${draw.join()}`).toEqual([]);
      const quarters = [1, 6, 7, 10].map((r) => zone(pos(draw, `e${r}`), 16, 4));
      expect(new Set(quarters).size, `lot ${s}: ${draw.join()}`).toBe(4);
    }
  });

  it('audit reproducer: 3 groups × 3, lot t3/3/3/0 → every group in three different quarters', () => {
    const list = groupEntries(3, 3);
    const draw = drawBracket(list, seededRandom('t3/3/3/0')).draw;
    for (const ps of keyPlaces(draw, list).values()) {
      expect(new Set(ps.map((p) => zone(p, 16, 4))).size).toBe(3);
    }
  });

  /** Every group: 1st/2nd in different halves, 1st–4th in different quarters, no R1 meeting. */
  const separatedOver = (g: number, q: number, lots: number): void => {
    const list = groupEntries(g, q);
    const size = bracketSize(list.length);
    for (let s = 0; s < lots; s += 1) {
      const draw = drawBracket(list, seededRandom(`q/${g}/${q}/${s}`)).draw;
      for (const rule of SEPARATION) {
        expect(holds(draw, list, rule), `lot ${s}, ${rule.name}: ${draw.join()}`).toBe(true);
      }
      expect(seeded(draw, list), `lot ${s}`).toBe(true);
      expect(size).toBe(draw.length);
    }
  };

  it.each([
    [2, 3],
    [2, 4],
    [3, 3],
    [3, 4],
    [4, 3],
    [4, 4],
  ])('%i groups × top %i over 200 lots: halves, quarters and round 1 separated', (g, q) => {
    separatedOver(g, q, 200);
  });

  const larger = Array.from({ length: 12 }, (_, i) => i + 5).flatMap((g) =>
    [3, 4].map((q): [number, number] => [g, q]),
  );
  it.each(larger)('%i groups × top %i over 30 lots: halves, quarters and round 1', (g, q) => {
    separatedOver(g, q, 30);
  });

  it(
    'keeps every rule the oracle can keep, on seeded places: random keys with byes, up to 16',
    { timeout: 120_000 },
    () => {
      const lot = seededRandom('oracle-fuzz/22');
      for (let t = 0; t < 300; t += 1) {
        const n = 3 + lot.nextInt(14);
        const keyCount = 1 + lot.nextInt(Math.max(1, Math.floor(n / 2)));
        const keys = Array.from({ length: n }, () =>
          lot.nextInt(4) === 0 ? undefined : `k${lot.nextInt(keyCount)}`,
        );
        const list = entries(n, keys);
        const draw = drawBracket(list, seededRandom(`of${t}`)).draw;
        const kept = achievable(list);
        const where = `case ${t} [${keys.join(',')}]: ${draw.join()}`;
        expect(seeded(draw, list), `${where} seeded places`).toBe(true);
        for (const rule of kept) {
          expect(holds(draw, list, rule), `${where} ${rule.name}`).toBe(true);
        }
      }
    },
  );
});

describe('drawBracket: seeded places are absolute, separation as far as possible (compliance spec §3)', () => {
  /** Over 20 lots: every entry on its tier, and exactly the levels the oracle can keep. */
  const keepsExactly = (keys: string, expected: readonly string[]): void => {
    const keyList = keys.split(',').map((k) => (k === '-' ? undefined : k));
    const list = entries(keyList.length, keyList);
    const kept = achievable(list);
    expect(names(kept)).toEqual(expected);
    for (let s = 0; s < 20; s += 1) {
      const draw = drawBracket(list, seededRandom(`absolute/${keys}/${s}`)).draw;
      expect(seeded(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
      for (const rule of rulesFor(draw.length)) {
        expect(holds(draw, list, rule), `lot ${s}, ${rule.name}: ${draw.join()}`).toBe(
          names(kept).includes(rule.name),
        );
      }
    }
  };

  it.each([
    ['k1,k0,k2,k1,k1,k1,k0', ['halves', 'byes/2']],
    ['k1,k3,k2,k4,k0,k2,k1,k3,k0,k0,k4,k0,k4', ['halves', 'firstRound', 'byes/2', 'byes/4']],
    ['k2,k0,k2,k0,k0,k1,k1,k0,k2,k0,k2,k0,k2', ['halves', 'quarters', 'byes/2', 'byes/4']],
  ])('review reproducer %s: on tier, the oracle levels kept', (keys, expected) => {
    keepsExactly(keys, expected);
  });

  it('6 entries k1,k2,-,k1,k2,k1: rank 6 stays on its tier, quarters and round 1 give way', () => {
    // 8-draw, byes against ranks 1, 2 (places 2, 7). k1 = ranks 1, 4, 6; k2 = ranks 2, 5. Rank 4
    // (k1's 2nd) needs the second half → 5, rank 3 → 4; rank 5 (k2's 2nd) the first half → 3;
    // rank 6 (k1's 3rd) is left with place 6, in k1's quarter 3 and facing rank 4 — it stays
    // there: quarters and round-1 separation give way, the seeded places do not.
    keepsExactly('k1,k2,-,k1,k2,k1', ['halves', 'byes/2']);
  });

  it('4-draw, one key: rank 3 stays on its tier and meets its key in round 1', () => {
    keepsExactly('k,k,k,-', ['halves', 'quarters']);
  });
});

describe('drawBracket: a search out of budget proves nothing', () => {
  it.each([
    ['f576', 'k2,k0,k0,k1,k3,k4,k0,k1,k1,k3,k3,k2,k0,k3,k1,k1,k1,k2'],
    ['f860', 'k4,k5,k6,k6,k8,k5,k7,k8,k2,k8,k2,k2,k2,k8,k3,k2,k3,k0,k5,k5,k2'],
  ])('lot %s, keys %s: halves kept (a draw keeping them exists)', (lot, keys) => {
    const list = entries(keys.split(',').length, keys.split(','));
    const draw = drawBracket(list, seededRandom(lot)).draw;
    expect(holds(draw, list, SEPARATION[0] as Rule), draw.join()).toBe(true);
  });
});

describe('drawBracket: relaxing rules no draw can keep', () => {
  it('keeps halves and quarters when no draw keeps round 1 too (k0 ×6 of 9, byes against 1–7)', () => {
    // Ranks 1, 2, 5, 7 take four quarters. Holders 1–7 leave one round-1 pair, between the
    // tier places of rank 8 and rank 9 — both k0, so round-1 separation is out of reach.
    const keys = ['k0', 'k0', undefined, undefined, 'k0', undefined, 'k0', 'k0', 'k0'];
    const list = entries(9, keys);
    expect(names(achievable(list))).toEqual(['halves', 'quarters', 'byes/2', 'byes/4']);
    for (let s = 0; s < 20; s += 1) {
      const draw = drawBracket(list, seededRandom(`relax/${s}`)).draw;
      expect([...draw].filter((c) => c !== null)).toHaveLength(9);
      expect(allOnTier(draw, list), `lot ${s}: ${draw.join()}`).toBe(true);
      for (const rule of achievable(list)) {
        expect(holds(draw, list, rule), `lot ${s}: ${rule.name}`).toBe(true);
      }
    }
  });
});

describe('drawBracket: the draw notes say which levels were relaxed and why', () => {
  it('reports nothing relaxed when every level holds (8 groups × 2)', () => {
    expect(drawBracket(groupEntries(8, 2), seededRandom('notes/full')).notes).toEqual({
      relaxed: [],
    });
  });

  it('reports a level proven impossible (4-draw, one key ×3: round 1)', () => {
    const list = entries(4, ['k', 'k', 'k', undefined]);
    expect(drawBracket(list, seededRandom('notes/k3')).notes).toEqual({
      relaxed: [{ kind: 'firstRound', level: 2, reason: 'impossible' }],
    });
  });

  it('reports round 1 proven impossible for k0 ×6 of 9', () => {
    const keys = ['k0', 'k0', undefined, undefined, 'k0', undefined, 'k0', 'k0', 'k0'];
    expect(drawBracket(entries(9, keys), seededRandom('notes/k0')).notes).toEqual({
      relaxed: [{ kind: 'firstRound', level: 4, reason: 'impossible' }],
    });
  });

  it("reports 'budget' for every level when each bounded search runs out (budget 1)", () => {
    const list = entries(6, ['k1', 'k2', undefined, 'k1', 'k2', undefined]);
    const { draw, notes } = drawBracket(list, seededRandom('notes/budget'), 1);
    expect(notes).toEqual({
      relaxed: [
        { kind: 'separation', level: 1, reason: 'budget' },
        { kind: 'separation', level: 2, reason: 'budget' },
        { kind: 'firstRound', level: 3, reason: 'budget' },
        { kind: 'byes', level: 1, reason: 'budget' },
      ],
    });
    // Rules 1–2 still hold: every entry placed on its tier.
    expect(draw.filter((c) => c !== null)).toHaveLength(6);
    expect(allOnTier(draw, list), draw.join()).toBe(true);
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
