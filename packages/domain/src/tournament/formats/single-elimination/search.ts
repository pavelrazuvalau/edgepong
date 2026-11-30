/**
 * Lot-ordered backtracking for the knockout draw (see draw.ts). Picks are placed in seed order;
 * for each, its candidate places (from the caller: fixed, tier or any free place) that every
 * rule `allows` are drawn by lot one at a time — `random.nextInt(remaining)` — and the first
 * whose placement keeps every rule `open` and leads to a complete draw is kept. So each pick is
 * a uniform lot among the places from which the draw can still be completed, and the search
 * finds a draw keeping all rules whenever one exists — within its budget of placements, after
 * which it gives up as if none existed. Dead ends are remembered (by the free,
 * taken and bye places and the zone counts of the keys still being placed), so no sub-draw is
 * searched twice.
 */
import type { RandomSource } from '../../../shared/random.js';
import { BYE, place, unplace, type Board, type Pick } from './board.js';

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

/** Identifies what the rest of the search depends on: occupancy and open keys' zone counts. */
function stateKey(board: Board): string {
  const cells = board.cells.map((c) => (c >= 0 ? 'x' : c === BYE ? '-' : '.')).join('');
  const keys = board.keyZones
    .map((zones, k) =>
      (board.keyPlaced[k] as number) < (board.keyTotals[k] as number)
        ? (zones[board.keyDepth - 1] ?? []).join(',')
        : '',
    )
    .join(';');
  return `${cells}|${keys}`;
}

/** Fills `board` with every pick from `from` on; false (board unchanged) when impossible. */
export function fill(search: Search, from = 0, dead = new Set<string>()): boolean {
  const { board, picks, rules, random } = search;
  const pick = picks[from];
  if (pick === undefined) return true;
  const key = stateKey(board);
  if (dead.has(key)) return false;
  const options = search
    .candidates(board, pick)
    .filter((p) => rules.every((r) => r.allows(board, pick, p)));
  while (options.length > 0) {
    if (search.budget.left <= 0) return false;
    search.budget.left -= 1;
    const i = random.nextInt(options.length);
    const p = options[i] as number;
    place(board, pick, p);
    if (rules.every((r) => r.open(board)) && fill(search, from + 1, dead)) return true;
    unplace(board, pick, p);
    options.splice(i, 1);
  }
  dead.add(key);
  return false;
}
