/**
 * Separation by `separationKey` over halves and quarters (TR-6; Reg 3.6.3.3 by analogy with
 * associations) as a search rule, one per zone level (1 = halves, 2 = quarters):
 *
 * - halves: the 1st and 2nd of a key in different halves;
 * - quarters: the 1st–4th in four different quarters (the 3rd and 4th in quarters the first
 *   two do not hold).
 *
 * A key's later entries are not spread over halves or quarters (Reg 3.6.3.4: they are separated
 * only in the first round, `first-round.ts`). Entries are placed in seed order, so a key's
 * placed entries are always a prefix of it.
 */
import type { Board, Pick } from './board.js';
import { zoneOf } from './board.js';
import type { Rule } from './search.js';

/** How many of a key's t entries level d separates: the first 2 (halves) or 4 (quarters). */
export function separated(t: number, d: number): number {
  return Math.min(t, d === 1 ? 2 : 4);
}

/** Entries key k holds in zone z of level d. */
const heldIn = (board: Board, k: number, d: number, z: number): number =>
  ((board.keyZones[k] as number[][])[d - 1] as number[])[z] as number;

/**
 * Every place gets filled, so the free places F of zone z (level d, zones of at least a pair)
 * must be covered by a holders (two places each, with their byes) and F − 2a other entries. A
 * key may still send there one of its separated entries if it holds none of them there, and
 * any of its later entries. This bounds a per zone; the bounds must admit the holders to come.
 */
function fillable(board: Board, d: number): boolean {
  const parts = 2 ** d;
  if (board.size / parts < 2) return true;
  const { keyless } = board;
  const looseHolders = Math.max(0, keyless.holders - keyless.placed);
  const looseLeft = keyless.total - keyless.placed;
  const holdersLeft = board.byes - board.byesPlaced;
  const free = board.freeZones[d - 1] as number[];
  const pairs = board.freePairs[d - 1] as number[];
  let low = 0;
  let high = 0;
  const ok = free.every((f, z) => {
    let [hu, nu, tu] = [looseHolders, looseLeft - looseHolders, looseLeft];
    board.keyTotals.forEach((t, k) => {
      const placed = board.keyPlaced[k] as number;
      const m = separated(t, d);
      const first = Math.min(Math.max(0, m - placed), Math.max(0, 1 - heldIn(board, k, d, z)));
      const room = first + t - Math.max(m, placed);
      const holders = Math.max(0, (board.keyHolders[k] as number) - placed);
      hu += Math.min(room, holders);
      nu += Math.min(room, t - placed - holders);
      tu += room;
    });
    const min = Math.max(0, Math.ceil((f - nu) / 2), f - tu);
    const max = Math.min(hu, pairs[z] as number, Math.floor(f / 2));
    low += min;
    high += max;
    return min <= max;
  });
  return ok && low <= holdersLeft && holdersLeft <= high;
}

/** Each key's separated entries still fit zones it does not hold; together they fit. */
function reachable(board: Board, d: number): boolean {
  const parts = 2 ** d;
  const need = Array.from({ length: parts }, () => 0);
  const keysOk = board.keyTotals.every((t, k) => {
    const placed = board.keyPlaced[k] as number;
    const m = separated(t, d);
    if (placed >= m) return true;
    // m ≤ parts: the first m need m different zones, so with m = parts every zone one.
    const low = m === parts ? 1 : 0;
    const zones = (board.keyZones[k] as number[][])[d - 1] as number[];
    let short = 0;
    zones.forEach((c, z) => {
      const gap = Math.max(0, low - c);
      short += gap;
      need[z] = (need[z] as number) + gap;
    });
    const open = zones.filter((c) => c === 0).length;
    return short <= m - placed && m - placed <= open;
  });
  const free = board.freeZones[d - 1] as number[];
  return keysOk && need.every((n, z) => n <= (free[z] as number));
}

/** Separation of every key's first entries over the zones of level d. */
export function separationRule(d: number): Rule {
  return {
    allows(board: Board, pick: Pick, p: number): boolean {
      if (pick.key === undefined) return true;
      const t = board.keyTotals[pick.key] as number;
      if (pick.nth > separated(t, d)) return true;
      return heldIn(board, pick.key, d, zoneOf(p, board.size, d)) === 0;
    },
    open: (board: Board): boolean => reachable(board, d) && fillable(board, d),
  };
}
