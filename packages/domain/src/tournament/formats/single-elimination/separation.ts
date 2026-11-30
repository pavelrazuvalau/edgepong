/**
 * Separation by `separationKey` (TR-6; Reg 3.6.3.3–4 by analogy) as a search rule, one per zone
 * level (1 = halves, 2 = quarters). For a key with t entries, taken in seed order, the counts per
 * zone of level d must be as even as possible — within floor(m / 2^d) .. ceil(m / 2^d) — for the
 * first m entries at each checkpoint m of the level:
 *
 * - halves, m = 2: the 1st and 2nd of a key in different halves;
 * - quarters, m = 4: the 1st–4th in four different quarters (the 3rd and 4th in quarters the
 *   first two do not hold);
 * - both, m = t: all entries of the key spread evenly over halves and over quarters (an even
 *   split at every level is the same as an even split of each half between its quarters).
 *
 * Entries are placed in seed order, so a key's placed entries are always a prefix of it.
 */
import type { Board, Pick } from './board.js';
import { zoneOf } from './board.js';
import type { Rule } from './search.js';

/** Smallest checkpoint ≥ n of level d: {2, t} for halves, {4, t} for quarters (≤ t). */
export function checkpoint(t: number, n: number, d: number): number {
  const m = d === 1 ? 2 : 4;
  return m >= n && m <= t ? m : t;
}

/** Sum over the zones of how far each is below `low`. */
const deficit = (zones: readonly number[], low: number): number =>
  zones.reduce((sum, c) => sum + Math.max(0, low - c), 0);

/**
 * Every place gets filled, so the free places F of zone z (level d, zones of at least a pair)
 * must be covered by a holders (two places each, with their byes) and F − 2a other entries, where
 * each key may still send at most min(left, ceil(t / 2^d) − held) entries there. This bounds a per
 * zone; the bounds must admit the holders still to come.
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
      const held = ((board.keyZones[k] as number[][])[d - 1] as number[])[z] as number;
      const room = Math.max(0, Math.min(t - placed, Math.ceil(t / parts) - held));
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

/** Each key can still reach its lower bounds; together they fit the free places. */
function reachable(board: Board, d: number): boolean {
  const parts = 2 ** d;
  const need = Array.from({ length: parts }, () => 0);
  const keysOk = board.keyTotals.every((t, k) => {
    const zones = (board.keyZones[k] as number[][])[d - 1] as number[];
    const placed = board.keyPlaced[k] as number;
    const m = checkpoint(t, placed, d);
    const lowT = Math.floor(t / parts);
    zones.forEach((c, z) => {
      need[z] = (need[z] as number) + Math.max(0, lowT - c);
    });
    return (
      deficit(zones, Math.floor(m / parts)) <= m - placed && deficit(zones, lowT) <= t - placed
    );
  });
  const free = board.freeZones[d - 1] as number[];
  return keysOk && need.every((n, z) => n <= (free[z] as number));
}

/** Separation of every key over the zones of level d. */
export function separationRule(d: number): Rule {
  const parts = 2 ** d;
  return {
    allows(board: Board, pick: Pick, p: number): boolean {
      if (pick.key === undefined) return true;
      const t = board.keyTotals[pick.key] as number;
      const zones = (board.keyZones[pick.key] as number[][])[d - 1] as number[];
      const held = zones[zoneOf(p, board.size, d)] as number;
      return held + 1 <= Math.ceil(checkpoint(t, pick.nth, d) / parts);
    },
    open: (board: Board): boolean => reachable(board, d) && fillable(board, d),
  };
}
