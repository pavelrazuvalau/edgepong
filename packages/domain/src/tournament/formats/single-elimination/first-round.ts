/**
 * First-round separation (TR-6; Reg 3.6.3.4 by analogy with associations) as a search rule: no
 * two entries of one key meet in round 1. For a key's 5th and later entries this is the only
 * separation; for its first four it already follows from the quarters (separation.ts) in draws
 * of 8 places or more. Checked when the second entry of a round-1 pair is placed — picks are
 * placed in seed order, so that is always the later one.
 */
import { partnerOf, type Board, type Pick } from './board.js';
import type { Rule } from './search.js';

export const firstRoundRule: Rule = {
  allows(board: Board, pick: Pick, p: number): boolean {
    if (pick.key === undefined) return true;
    const other = board.cells[partnerOf(p) - 1] as number;
    return other < 0 || board.keyOf[other] !== pick.key;
  },
  open: () => true,
};
