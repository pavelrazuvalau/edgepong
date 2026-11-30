/**
 * Where entries drawn on their tier (keyless ones and the first of each key) can still end up,
 * for the flow look-ahead (lookahead.ts). Such an entry is drawn among its tier's free places
 * (rule 3, draw.ts) unless all of them are gone by its turn. When more of those places are free
 * now than picks come before it, some is certainly still free then, so it can only end in a
 * quarter holding one; otherwise anywhere.
 */
import { isFree, partnerOf, zoneOf, type Board, type LoosePick } from './board.js';

const ANY = [0, 1, 2, 3];

/** Quarters a tier-drawn pick still to come can end in. */
export function tierQuarters(board: Board, pick: LoosePick): readonly number[] {
  const fits = (p: number): boolean =>
    isFree(board, p) && (!pick.needsBye || isFree(board, partnerOf(p)));
  const tier = pick.tier.filter(fits);
  if (tier.length <= pick.index - board.placed) return ANY;
  return [...new Set(tier.map((p) => zoneOf(p, board.size, 2)))].sort();
}

export interface LooseGroup {
  amount: number;
  quarters: readonly number[];
}

const cache = new WeakMap<Board, { version: number; groups: [LooseGroup[], LooseGroup[]] }>();

/** Keyless entries still to come with (`holders`) or without a bye, grouped by quarters. */
export function looseGroups(board: Board, holders: boolean): LooseGroup[] {
  let hit = cache.get(board);
  if (hit?.version !== board.version) {
    hit = { version: board.version, groups: [groupsOf(board, false), groupsOf(board, true)] };
    cache.set(board, hit);
  }
  return hit.groups[holders ? 1 : 0];
}

function groupsOf(board: Board, holders: boolean): LooseGroup[] {
  const groups = new Map<string, LooseGroup>();
  for (const pick of board.loose) {
    if (pick.index < board.placed || pick.needsBye !== holders) continue;
    const quarters = tierQuarters(board, pick);
    const id = quarters.join();
    const group = groups.get(id) ?? { amount: 0, quarters };
    groups.set(id, { amount: group.amount + 1, quarters });
  }
  return [...groups.values()];
}
