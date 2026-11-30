/**
 * Byes "distributed as evenly as possible throughout the first round" (Reg 3.6.1.2) as a search
 * rule, one per zone level d (1 = halves, 2 = quarters, 3 = eighths, … down to zones of four
 * places; a round-1 pair holds at most one bye anyway): with b byes in all, every zone of level d
 * holds floor(b / 2^d) .. ceil(b / 2^d) of them. Byes are fixed by their holders (ranks 1..b),
 * so a bye falls in the zone of the place its holder takes.
 */
import type { Board, Pick } from './board.js';
import { partnerOf, zoneOf } from './board.js';
import type { Rule } from './search.js';

export function byeSpreadRule(d: number): Rule {
  const parts = 2 ** d;
  return {
    allows(board: Board, pick: Pick, p: number): boolean {
      if (!pick.needsBye) return true;
      const zones = board.byeZones[d - 1] as number[];
      const held = zones[zoneOf(partnerOf(p), board.size, d)] as number;
      return held + 1 <= Math.ceil(board.byes / parts);
    },
    open(board: Board): boolean {
      const low = Math.floor(board.byes / parts);
      const zones = board.byeZones[d - 1] as number[];
      const pairs = board.freePairs[d - 1] as number[];
      const short = zones.map((c) => Math.max(0, low - c));
      const total = short.reduce((s, x) => s + x, 0);
      return (
        total <= board.byes - board.byesPlaced && short.every((x, z) => x <= (pairs[z] as number))
      );
    },
  };
}
