/**
 * Knockout draw (spec §4.5, ITTF Reg 3.6.1–3.6.3). Positions are 1-based; the returned array
 * holds position p at index p − 1, `null` for a bye. The draw is deterministic for a given
 * `RandomSource`; every "by lot" is a `random.nextInt(candidates)` pick.
 *
 * Fixed rules (never relaxed):
 * 1. `size = bracketSize(n)`, `b = size − n` byes. Entries are placed in seed order; their rank
 *    in that order (1-based) is their seed for the tiers, so gaps in seed numbers are fine.
 * 2. Byes go against ranks 1..b in rank order (Reg 3.6.1.2): such an entry only takes a place
 *    whose round-1 partner place is free, and that partner becomes the bye.
 * 3. Rank 1 → position 1, rank 2 → position `size` (Reg 3.6.2.3), whatever their keys. A rank-3+
 *    entry whose `separationKey` is new (or absent) is drawn among its tier's free places — 3–4
 *    bottom of the first half / top of the second; 5–8 bottom of odd / top of even quarters;
 *    9–16 the same for eighths; 17–32 for sixteenths; the pattern continues for larger draws —
 *    or, when every tier place is taken, among all free places. An entry whose key is already
 *    placed is drawn among all free places (separation overrides its tier, TR-6).
 *
 * Rules kept whenever some draw allows them, in priority order (`separation.ts`, `bye-spread.ts`):
 * 4. Separation over halves, then quarters: the 1st and 2nd of a key in different halves, the
 *    1st–4th in different quarters, all entries of a key split evenly over halves and quarters
 *    (Reg 3.6.3.3–4 by analogy).
 * 5. Byes as evenly as possible over halves, then quarters, eighths, … (Reg 3.6.1.2).
 *
 * A key held by a single entry separates nothing; that entry is treated as keyless.
 *
 * Method (`search.ts`): lot-ordered backtracking. Entries are placed in rank order; each one is
 * drawn by lot (uniformly) among the places allowed by 1–3 and the active rules from which the
 * rest of the draw can still be completed, so the result keeps every active rule exactly
 * whenever a draw keeping them exists. Dead ends are cut early by counting bounds per rule and
 * by a flow look-ahead over halves and quarters (`lookahead.ts`); they are remembered, so no
 * sub-draw is searched twice. All of 4–5 are tried first; if no draw keeps them all (only
 * possible with keys), the active set is rebuilt greedily in priority order — halves first, then
 * quarters, then the bye levels — each rule added when a draw keeping it together with the rules
 * added before is found; the last draw found is used. Rules 1–3 come first: a keyed entry stays
 * on its tier even where leaving it would let its key split evenly (then separation gives way).
 *
 * Guard: one search may try at most max(256, 16 · n) placements. A search that runs out proves
 * nothing, so the same rule set is searched again with fresh lots (the next numbers of the same
 * `RandomSource`), up to 4 searches; a rule is left out only when an exhaustive search proves
 * that no draw keeps it (with the rules kept before it) or all 4 searches run out. The effort is
 * thus bounded by 4 · (rule levels + 1) searches. Realistic plans (group winners, runners-up, …,
 * any byes) never come near the bound — a 128-draw from 16 groups × 4 plus 36 keyless entries
 * takes at most ~4 placements per entry — but with arbitrary keys an existing draw could still
 * be missed when all 4 searches run out; then that rule alone is relaxed, the others are kept.
 *
 * Precondition: `entries` are validated by the caller (distinct ids and seeds) —
 * `singleElimination.initialize` does that; `drawBracket` does not check again.
 */

import type { RandomSource } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import {
  createBoard,
  isFree,
  partnerOf,
  type Board,
  type Census,
  type LoosePick,
  type Pick,
} from './board.js';
import { byeSpreadRule } from './bye-spread.js';
import type { ActiveRules } from './active.js';
import { lookaheadRule } from './lookahead.js';
import { fill, type Outcome, type Rule } from './search.js';
import { separationRule } from './separation.js';

/** Placements one search may try (see search.ts): a guard against exponential dead ends. */
const BUDGET_PER_ENTRY = 16;
const MIN_BUDGET = 256;
/** Searches (restarts with fresh lots) per rule set before an unproven rule set is given up. */
const RUNS = 4;

/** Next power of two ≥ `entries`, at least 2 (Reg 3.6.1.1). */
export function bracketSize(entries: number): number {
  let size = 2;
  while (size < entries) size *= 2;
  return size;
}

/** Reg 3.6.2.3 places of the tier holding `rank` (≥ 3). */
function tierPlaces(rank: number, size: number): number[] {
  let parts = 1;
  while (2 * parts < rank) parts *= 2;
  const unit = size / parts;
  return Array.from({ length: parts }, (_, i) => (i % 2 === 0 ? (i + 1) * unit : i * unit + 1));
}

/** Places a pick may take under rules 1–3. */
function candidates(board: Board, pick: Pick): number[] {
  const { size } = board;
  if (pick.index === 0) return [1];
  if (pick.index === 1) return [size];
  const fits = (p: number): boolean =>
    isFree(board, p) && (!pick.needsBye || isFree(board, partnerOf(p)));
  const tier = pick.nth === 1 ? tierPlaces(pick.index + 1, size).filter(fits) : [];
  if (tier.length > 0) return tier;
  return Array.from({ length: size }, (_, i) => i + 1).filter(fits);
}

/** One relaxable rule: separation or bye spread at one zone level. */
interface Level {
  kind: keyof ActiveRules;
  level: number;
}

/** Rules 4–5 in priority order for a draw of `size` places. */
function levelsFor(size: number): Level[] {
  const depth = Math.round(Math.log2(size));
  const separation = [1, 2].filter((d) => d <= depth);
  const byes = Array.from({ length: Math.max(0, depth - 2) }, (_, i) => i + 1);
  return [
    ...separation.map((level): Level => ({ kind: 'separation', level })),
    ...byes.map((level): Level => ({ kind: 'byes', level })),
  ];
}

function rulesOf(levels: readonly Level[]): Rule[] {
  const of = (kind: Level['kind']): number[] =>
    levels.filter((l) => l.kind === kind).map((l) => l.level);
  const active: ActiveRules = { separation: of('separation'), byes: of('byes') };
  return [
    ...active.separation.map(separationRule),
    ...active.byes.map(byeSpreadRule),
    lookaheadRule(active),
  ];
}

/**
 * Rank-ordered picks and the entry counts per separation key. A key held by one entry only
 * separates nothing, so its entry counts as keyless (it is drawn on its tier either way).
 */
function picksOf(entries: readonly SeededEntry[], byes: number): [Pick[], Census] {
  const sorted = [...entries].sort((x, y) => x.seed - y.seed);
  const size = bracketSize(entries.length);
  const count = new Map<string, number>();
  for (const e of sorted) {
    if (e.separationKey !== undefined) {
      count.set(e.separationKey, (count.get(e.separationKey) ?? 0) + 1);
    }
  }
  const keyIndex = new Map<string, number>();
  const totals: number[] = [];
  const holders: number[] = [];
  const picks = sorted.map((e, index): Pick => {
    const name = e.separationKey;
    const needsBye = index < byes;
    if (name === undefined || count.get(name) === 1)
      return { index, key: undefined, nth: 1, needsBye };
    const key = keyIndex.get(name) ?? totals.length;
    keyIndex.set(name, key);
    totals[key] = (totals[key] ?? 0) + 1;
    holders[key] = (holders[key] ?? 0) + (needsBye ? 1 : 0);
    return { index, key, nth: totals[key], needsBye };
  });
  const keyless = picks.filter((p) => p.key === undefined);
  const tiered = (p: Pick): LoosePick => ({
    index: p.index,
    needsBye: p.needsBye,
    tier: p.index < 2 ? [] : tierPlaces(p.index + 1, size),
  });
  const census: Census = {
    loose: keyless.map(tiered),
    keyFirst: picks.filter((p) => p.key !== undefined && p.nth === 1).map(tiered),
    keyTotals: totals,
    keyHolders: holders,
    keyless: keyless.length,
    keylessHolders: keyless.filter((p) => p.needsBye).length,
  };
  return [picks, census];
}

/** First-round draw: seeds by tier, byes against the top seeds, separation, even byes. */
export function drawBracket(
  entries: readonly SeededEntry[],
  random: RandomSource,
): (EntryId | null)[] {
  const size = bracketSize(entries.length);
  const byes = size - entries.length;
  const [picks, census] = picksOf(entries, byes);
  const ids = [...entries].sort((x, y) => x.seed - y.seed).map((e) => e.entryId);
  const search = (levels: readonly Level[], budget: number): [Outcome, Board] => {
    const board = createBoard(size, census, byes);
    const rules = rulesOf(levels);
    return [fill({ board, picks, rules, candidates, random, budget: { left: budget } }), board];
  };
  const budget = Math.max(MIN_BUDGET, BUDGET_PER_ENTRY * entries.length);
  /** A draw keeping `levels`, `impossible` when proven that none exists, else `budget`. */
  const attempt = (levels: readonly Level[]): Board | Exclude<Outcome, 'found'> => {
    for (let run = 0; run < RUNS; run += 1) {
      const [outcome, board] = search(levels, budget);
      if (outcome === 'found') return board;
      if (outcome === 'impossible') return outcome;
    }
    return 'budget';
  };
  const all = levelsFor(size);
  const relaxed = (): Board => {
    const kept: Level[] = [];
    let best: Board | undefined;
    for (const rule of all) {
      const found = attempt([...kept, rule]);
      if (typeof found !== 'string') {
        kept.push(rule);
        best = found;
      }
    }
    if (best !== undefined) return best;
    // Rules 1–3 alone always leave every pick a free place: no dead end, no budget needed.
    const [outcome, board] = search([], Infinity);
    if (outcome !== 'found') throw new Error(`Knockout draw without separation: ${outcome}`);
    return board;
  };
  const first = attempt(all);
  const board = typeof first === 'string' ? relaxed() : first;
  return board.cells.map((c) => (c >= 0 ? (ids[c] as EntryId) : null));
}
