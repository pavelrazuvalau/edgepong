/**
 * The places a pick may take before the relaxable rules filter them (draw.ts, rules 1–2): its
 * seeded places (seeded-places.ts) — never any other place.
 */
import { isFree, partnerOf, type Board, type Pick } from './board.js';
import { tierPlaces } from './seeded-places.js';

/**
 * Places a pick may take under rules 1–2: rank 1 → 1, rank 2 → last; any other rank its tier's
 * free places, a bye holder only those whose partner place is free. Every tier has as many
 * places as entries, except that byes make the last tier hold fewer entries than places (they
 * fall on partners of holders' places), so the list is never empty.
 */
export function candidates(board: Board, pick: Pick): number[] {
  const { size } = board;
  if (pick.index === 0) return [1];
  if (pick.index === 1) return [size];
  const fits = (p: number): boolean =>
    isFree(board, p) && (!pick.needsBye || isFree(board, partnerOf(p)));
  return tierPlaces(pick.index + 1, size).filter(fits);
}
