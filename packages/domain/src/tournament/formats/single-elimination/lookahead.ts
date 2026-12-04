/**
 * Look-ahead for the draw search (see draw.ts, search.ts): can the picks still to come keep the
 * active rules? Bye holders come first (ranks 1..b), the other entries after them fill exactly
 * the places the holders leave, so the two are checked as flows (`holdersFit`, `othersFit`) tied
 * together by how many holders each quarter gets: a quarter with F free places and a more holders
 * leaves F − 2a places for the others. The holder counts per quarter allowed by the bye shares
 * are first checked as ranges (both flows with the quarter's bounds), then, when that passes,
 * one combination at a time (at most 2 values per quarter when quarters are kept; with more
 * than 16 combinations the range check stands alone). A necessary condition: the search
 * stays exact, this only cuts dead ends early.
 */
import type { Board } from './board.js';
import { othersFit } from './entry-flow.js';
import type { ActiveRules } from './active.js';
import type { Bounds } from './flow.js';
import { holdersFit, quarterHolders } from './holder-flow.js';
import type { Rule } from './search.js';

const MAX_COMBINATIONS = 16;

/** Holder counts per quarter within `bounds`, summing to `total` (empty if more than `max`). */
function combinations(bounds: readonly Bounds[], total: number, max: number): number[][] {
  let out: number[][] = [[]];
  for (const [low, high] of bounds) {
    out = out.flatMap((prefix) =>
      Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => [...prefix, low + i]),
    );
    if (out.length > max * 8) return [];
  }
  const fit = out.filter((a) => a.reduce((s, x) => s + x, 0) === total);
  return fit.length <= max ? fit : [];
}

export function lookaheadRule(active: ActiveRules): Rule {
  return {
    allows: () => true,
    open(board: Board): boolean {
      if (board.depth < 3) return true;
      const free = board.freeZones[1] as number[];
      const left = board.byes - board.byesPlaced;
      if (left === 0)
        return othersFit(
          board,
          active,
          free.map((f) => [f, f] as const),
        );
      const bounds = free.map((_, q) => quarterHolders(board, active, q));
      const others = free.map((f, q) => {
        const [low, high] = bounds[q] as [number, number];
        return [Math.max(0, f - 2 * high), Math.max(0, f - 2 * low)] as const;
      });
      if (!holdersFit(board, active) || !othersFit(board, active, others)) return false;
      if (bounds.every(([low, high]) => low === high)) return true;
      const options = combinations(bounds, left, MAX_COMBINATIONS);
      if (options.length === 0) return true;
      return options.some(
        (a) =>
          othersFit(
            board,
            active,
            free.map((f, q) => [f - 2 * (a[q] as number), f - 2 * (a[q] as number)] as const),
          ) && holdersFit(board, active, a),
      );
    },
  };
}
