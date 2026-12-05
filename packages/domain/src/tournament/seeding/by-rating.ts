import { shuffle, type RandomSource } from '../../shared/random.js';
import type { SeededEntry } from '../format.js';
import type { EntryId } from '../ids.js';

/**
 * Descending rating, seeds 1..n. Procedure (vectors pin it): stable-sort by rating descending,
 * then for each group of equal ratings with 2+ members, in order of appearance (highest rating
 * first), replace the group by `shuffle(group, random)`. Groups of one draw nothing.
 *
 * The result depends on the input order (equal ratings keep it before the shuffle): for the same
 * field to give the same seeds whatever order its entries were added in, the caller sorts the
 * entries first (`app-core` sorts by `playerId`).
 */
export function seedByRating(
  entries: readonly { readonly entryId: EntryId; readonly rating: number }[],
  random: RandomSource,
): readonly SeededEntry[] {
  const sorted = [...entries].sort((x, y) => y.rating - x.rating);
  const ordered: EntryId[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j]?.rating === sorted[i]?.rating) j += 1;
    const group = sorted.slice(i, j).map((e) => e.entryId);
    ordered.push(...(group.length > 1 ? shuffle(group, random) : group));
    i = j;
  }
  return ordered.map((entryId, k) => ({ entryId, seed: k + 1 }));
}
