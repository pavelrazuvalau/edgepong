/**
 * The quarters separation still leaves an entry to come, judged from its key's entries placed
 * so far (a relaxation: earlier entries of its key still to come are left out). For the tier
 * look-ahead (tier-fit.ts, tier-split.ts).
 */
import type { ActiveRules } from './active.js';
import type { Board, Pick } from './board.js';
import { separated } from './separation.js';

export const ALL_QUARTERS = 0b1111;
const HALF = [0b0011, 0b1100];

/** Quarters (bit q) separation still leaves `pick`, given its key's entries placed so far. */
export function quartersFor(board: Board, active: ActiveRules, pick: Pick): number {
  if (pick.key === undefined) return ALL_QUARTERS;
  const t = board.keyTotals[pick.key] as number;
  const zones = board.keyZones[pick.key] as number[][];
  let mask = ALL_QUARTERS;
  if (active.separation.includes(1) && pick.nth <= separated(t, 1)) {
    (zones[0] as number[]).forEach((c, h) => {
      if (c > 0) mask &= ~(HALF[h] as number);
    });
  }
  if (active.separation.includes(2) && pick.nth <= separated(t, 2)) {
    (zones[1] as number[]).forEach((c, q) => {
      if (c > 0) mask &= ~(1 << q);
    });
  }
  return mask;
}

/** Is `pick` one of its key's first four, which separation keeps in different quarters? */
export function quarterSeparated(board: Board, active: ActiveRules, pick: Pick): boolean {
  if (pick.key === undefined || !active.separation.includes(2)) return false;
  return pick.nth <= separated(board.keyTotals[pick.key] as number, 2);
}
