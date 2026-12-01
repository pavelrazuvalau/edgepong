/**
 * The places a pick may take before the relaxable rules filter them (draw.ts, rules 1–2): its
 * seeded places (seeded-places.ts), with the tier move that separation may need.
 */
import { isFree, partnerOf, type Board, type Pick } from './board.js';
import type { Rule, Search } from './search.js';
import { placesOf, tierParts, tierPlaces } from './seeded-places.js';

/** Places of the tier after the one holding `rank` (≥ 3); none for the draw's last tier. */
function nextTierPlaces(rank: number, size: number): number[] {
  const parts = 2 * tierParts(rank);
  return parts < size ? placesOf(parts, size) : [];
}

/**
 * Places a pick may take under rules 1–2 (draw.ts), given the separation rules in force
 * (`separating`) and the most tier moves allowed (`moves`): rank 1 → 1, rank 2 → last; a bye
 * holder only where its partner place is free; otherwise its tier's free places — unless the
 * pick is keyed, none of them keeps `separating` and a move is left: then the next tier's free
 * places (a move, when that tier has any). An entry whose tier has no free place left (one went
 * to a move) takes a free place of a better tier — the one the move left.
 */
export function candidatesFor(separating: readonly Rule[], moves: number): Search['candidates'] {
  return (board: Board, pick: Pick): number[] => {
    const { size } = board;
    if (pick.index === 0) return [1];
    if (pick.index === 1) return [size];
    const fits = (p: number): boolean =>
      isFree(board, p) && (!pick.needsBye || isFree(board, partnerOf(p)));
    const own = tierPlaces(pick.index + 1, size).filter(fits);
    if (own.length === 0) {
      const parts = tierParts(pick.index + 1);
      return board.tierOf.flatMap((t, i) => (t < parts && fits(i + 1) ? [i + 1] : []));
    }
    if (pick.key === undefined || board.moves >= moves) return own;
    const keeps = (p: number): boolean => separating.every((r) => r.allows(board, pick, p));
    if (own.some(keeps)) return own;
    const next = nextTierPlaces(pick.index + 1, size).filter(fits);
    return next.length > 0 ? next : own;
  };
}
