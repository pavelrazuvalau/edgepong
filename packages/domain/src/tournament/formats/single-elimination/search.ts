/**
 * Lot-ordered backtracking for the knockout draw (see draw.ts). Picks are placed in seed order;
 * for each, its candidate places (from the caller: fixed, tier or any free place) that every
 * rule `allows` are drawn by lot one at a time — `random.nextInt(remaining)` — and the first
 * whose placement keeps every rule `open` and leads to a complete draw is kept. So each pick is
 * a uniform lot among the places from which the draw can still be completed, and the search
 * finds a draw keeping all rules whenever one exists. It reports `impossible` only after an
 * exhaustive search; when its budget of placements runs out first it reports `budget` and
 * proves nothing. Dead ends are remembered (by the free, taken and bye places, the key of each
 * placed entry whose round-1 partner place is still free, the zone counts of the keys still
 * being placed and the tier moves made), so no sub-draw is searched twice.
 */
import type { RandomSource } from '../../../shared/random.js';
import { BYE, FREE, partnerOf, place, unplace, type Board, type Pick } from './board.js';

/** One constraint on the draw, checked while the search places picks. */
export interface Rule {
  /** False when putting `pick` on place p would break the rule outright. */
  allows(board: Board, pick: Pick, p: number): boolean;
  /** False when the picks still to come can no longer keep the rule (counting bound). */
  open(board: Board): boolean;
}

export interface Search {
  board: Board;
  picks: readonly Pick[];
  rules: readonly Rule[];
  /** Places `pick` may take before the rules are applied (Reg 3.6.2.3 tiers, bye partners). */
  candidates(board: Board, pick: Pick): number[];
  random: RandomSource;
  /** Placements the search may still try; when they run out it gives up (returns false). */
  budget: { left: number };
}

/**
 * Identifies what the rest of the search depends on: occupancy, the keys facing a free place in
 * round 1 (first-round separation) and open keys' zone counts.
 */
function stateKey(board: Board): string {
  const cells = board.cells
    .map((c, i) => {
      if (c === BYE) return '-';
      if (c === FREE) return '.';
      const key = board.keyOf[c];
      return key === undefined || board.cells[partnerOf(i + 1) - 1] !== FREE ? 'x' : `(${key})`;
    })
    .join('');
  const keys = board.keyZones
    .map((zones, k) =>
      (board.keyPlaced[k] as number) < (board.keyTotals[k] as number)
        ? (zones[board.keyDepth - 1] ?? []).join(',')
        : '',
    )
    .join(';');
  return `${cells}|${keys}|${board.moves}`;
}

/**
 * How a search ended: a complete draw is on the board (`found`), every way on was tried and
 * none completes (`impossible`), or the budget ran out first (`budget` — nothing is proven).
 */
export type Outcome = 'found' | 'impossible' | 'budget';

/** Fills `board` with every pick from `from` on; unless `found`, the board is left unchanged. */
export function fill(search: Search, from = 0, dead = new Set<string>()): Outcome {
  const { board, picks, rules, random } = search;
  const pick = picks[from];
  if (pick === undefined) return 'found';
  const key = stateKey(board);
  if (dead.has(key)) return 'impossible';
  const options = search
    .candidates(board, pick)
    .filter((p) => rules.every((r) => r.allows(board, pick, p)));
  while (options.length > 0) {
    if (search.budget.left <= 0) return 'budget';
    search.budget.left -= 1;
    const i = random.nextInt(options.length);
    const p = options[i] as number;
    place(board, pick, p);
    const outcome = rules.every((r) => r.open(board)) ? fill(search, from + 1, dead) : 'impossible';
    if (outcome === 'found') return outcome;
    unplace(board, pick, p);
    if (outcome === 'budget') return outcome;
    options.splice(i, 1);
  }
  dead.add(key);
  return 'impossible';
}
