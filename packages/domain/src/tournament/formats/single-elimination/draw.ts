/**
 * Knockout draw (spec §4.5 as superseded by docs/specs/2026-12-01-ittf-compliance-design.md §3,
 * ITTF Reg 3.6.1–3.6.3). Positions are 1-based; `draw` holds position p at index p − 1, `null`
 * for a bye, and `notes` lists the levels of 3–4 left out and why. The draw
 * is deterministic for a given `RandomSource`; every "by lot" is a `random.nextInt(candidates)`
 * pick. Entries are placed in seed order; their rank in that order (1-based) is their seed, so
 * gaps in seed numbers are fine. `size = bracketSize(n)`, `b = size − n` byes.
 *
 * Levels, in priority order; each is a property of the finished draw, independent of the lot
 * order:
 * 1. Byes against ranks 1..b in rank order (Reg 3.6.1.2): such an entry only takes a place whose
 *    round-1 partner place is free, and that partner becomes the bye. Never relaxed.
 * 2. Seeded places (Reg 3.6.2.3, `seeded-places.ts`, `tiers.ts`): rank 1 → 1, rank 2 → `size`;
 *    every other entry is drawn among the free places of its own tier — 3–4 bottom of the first
 *    half / top of the second; 5–8 bottom of odd / top of even quarters; 9–16 the same for
 *    eighths; 17–32 for sixteenths; the pattern continues for larger draws. Absolute: never
 *    relaxed, whatever the keys — separation only chooses which place of the tier.
 * 3. Separation by `separationKey` like association separation, "as far as possible" (Reg
 *    3.6.3.1, 3.6.3.3–4 by analogy, TR-6), in this order: (a) a key's 1st and 2nd in different
 *    halves; (b) its 1st–4th in four different quarters (`separation.ts`); (c) no two entries
 *    of a key in one round-1 match (`first-round.ts`) — for its 5th and later entries the only
 *    separation: they are not spread over halves or quarters.
 * 4. Byes as evenly as possible over halves, then quarters, eighths, … (Reg 3.6.1.2).
 * Each of 3a–4 is kept whenever a draw keeping it together with the levels kept before it exists,
 * subject to the search guard below.
 *
 * A key held by a single entry separates nothing; that entry is treated as keyless.
 *
 * Method (`search.ts`): lot-ordered backtracking. Entries are placed in rank order; each one is
 * drawn by lot (uniformly) among the places allowed by 1–2 and the active rules from which the
 * rest of the draw can still be completed, so the result keeps every active rule exactly
 * whenever a draw keeping them exists. Dead ends are cut early by counting bounds per rule and
 * by flow look-aheads over halves and quarters (`lookahead.ts`, per tier `tier-fit.ts`); they
 * are remembered, so no sub-draw is searched twice. All of 3–4 are tried first; if no draw
 * keeps them all (only possible with keys), the active set is rebuilt greedily in priority
 * order — 3a, 3b, 3c, then the bye levels — each rule added when a draw keeping it together
 * with the rules added before is found; the last draw found is used.
 *
 * Guard: one search may try at most max(256, 16 · n) placements. A search that runs out proves
 * nothing, so the same rule set is searched again with fresh lots (the next numbers of the same
 * `RandomSource`), up to 4 searches. A rule is left out when an exhaustive search proves that no
 * draw keeps it with the rules kept before it (`notes`: reason `impossible`), or when all 4
 * searches run out (reason `budget`: a draw keeping it may exist — the accepted residual). The
 * effort is thus bounded by 4 · (rule levels + 1) searches. Realistic plans (group winners,
 * runners-up, …, any byes) never come near the bound — the draws of 2–40 groups × 2–4 take at
 * most ~2 placements per entry — but with arbitrary keys an existing draw can be missed; then
 * that rule alone is relaxed and reported as `budget`, the others are kept.
 *
 * Precondition: `entries` are validated by the caller (distinct ids and seeds) —
 * `singleElimination.initialize` does that; `drawBracket` does not check again.
 */

import type { RandomSource } from '../../../shared/random.js';
import type { DrawNotes, DrawRelaxation, SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { createBoard, type Board, type Census, type LoosePick, type Pick } from './board.js';
import { byeSpreadRule } from './bye-spread.js';
import type { ActiveRules } from './active.js';
import { firstRoundRule } from './first-round.js';
import { lookaheadRule } from './lookahead.js';
import { fill, type Outcome, type Rule } from './search.js';
import { separationRule } from './separation.js';
import { tierPlaces } from './seeded-places.js';
import { tierFitRule } from './tier-fit.js';
import { candidates } from './tiers.js';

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

/** One relaxable rule: separation (halves, quarters, round 1) or bye spread at one level. */
type Level = Omit<DrawRelaxation, 'reason'>;

/** A first-round draw and what it relaxed. */
export interface KnockoutDraw {
  /** Position p at index p − 1, `null` for a bye. */
  draw: (EntryId | null)[];
  notes: DrawNotes;
}

/** Rules 3–4 (relaxable) in priority order for a draw of `size` places. */
function levelsFor(size: number): Level[] {
  const depth = Math.round(Math.log2(size));
  const separation = [1, 2].filter((d) => d <= depth);
  const byes = Array.from({ length: Math.max(0, depth - 2) }, (_, i) => i + 1);
  return [
    ...separation.map((level): Level => ({ kind: 'separation', level })),
    { kind: 'firstRound', level: depth },
    ...byes.map((level): Level => ({ kind: 'byes', level })),
  ];
}

/** The search rules for `levels`. */
function rulesOf(levels: readonly Level[]): Rule[] {
  const of = (kind: Level['kind']): number[] =>
    levels.filter((l) => l.kind === kind).map((l) => l.level);
  const active: ActiveRules = { separation: of('separation'), byes: of('byes') };
  return [
    ...active.separation.map(separationRule),
    ...(of('firstRound').length > 0 ? [firstRoundRule] : []),
    ...active.byes.map(byeSpreadRule),
    lookaheadRule(active),
    tierFitRule(active),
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
    picks,
    loose: keyless.map(tiered),
    keyFirst: picks.filter((p) => p.key !== undefined && p.nth === 1).map(tiered),
    keyTotals: totals,
    keyHolders: holders,
    keyless: keyless.length,
    keylessHolders: keyless.filter((p) => p.needsBye).length,
  };
  return [picks, census];
}

/** A draw keeping `levels`; `impossible` when proven that none exists, `budget` when every
 * run ran out first. */
type Attempt = (levels: readonly Level[]) => Board | Exclude<Outcome, 'found'>;

/**
 * The rules kept greedily in priority order: the last draw found, if any rule could be kept, and
 * each rule left out with why.
 */
function relaxed(
  attempt: Attempt,
  all: readonly Level[],
): { board: Board | undefined; relaxed: DrawRelaxation[] } {
  const kept: Level[] = [];
  const left: DrawRelaxation[] = [];
  let board: Board | undefined;
  for (const rule of all) {
    const found = attempt([...kept, rule]);
    if (typeof found === 'string') {
      left.push({ ...rule, reason: found });
    } else {
      kept.push(rule);
      board = found;
    }
  }
  return { board, relaxed: left };
}

/**
 * First-round draw: seeds by tier, byes against the top seeds, separation, even byes.
 * `budget`: placements per search (default max(256, 16 · n)); a parameter so the guard can be
 * exercised. Anything but a positive integer is a programming error and throws: NaN or Infinity
 * would switch the guard off, zero would relax every level as `budget`.
 */
export function drawBracket(
  entries: readonly SeededEntry[],
  random: RandomSource,
  budget = Math.max(MIN_BUDGET, BUDGET_PER_ENTRY * entries.length),
): KnockoutDraw {
  if (!Number.isInteger(budget) || budget <= 0) {
    throw new Error(`Knockout draw budget must be a positive integer, got ${budget}`);
  }
  const size = bracketSize(entries.length);
  const byes = size - entries.length;
  const [picks, census] = picksOf(entries, byes);
  const ids = [...entries].sort((x, y) => x.seed - y.seed).map((e) => e.entryId);
  const search = (levels: readonly Level[], limit: number): [Outcome, Board] => {
    const board = createBoard(size, census, byes);
    const rules = rulesOf(levels);
    return [fill({ board, picks, rules, candidates, random, budget: { left: limit } }), board];
  };
  const attempt: Attempt = (levels) => {
    for (let run = 0; run < RUNS; run += 1) {
      const [outcome, board] = search(levels, budget);
      if (outcome === 'found') return board;
      if (outcome === 'impossible') return outcome;
    }
    return 'budget';
  };
  const all = levelsFor(size);
  const first = attempt(all);
  const greedy = typeof first === 'string' ? relaxed(attempt, all) : { board: first, relaxed: [] };
  let board = greedy.board;
  if (board === undefined) {
    // Rules 1–2 alone always leave every pick a free place: no dead end, no budget needed.
    const [outcome, last] = search([], Infinity);
    if (outcome !== 'found') throw new Error(`Knockout draw without separation: ${outcome}`);
    board = last;
  }
  const draw = board.cells.map((c) => (c >= 0 ? (ids[c] as EntryId) : null));
  return { draw, notes: { relaxed: greedy.relaxed } };
}
