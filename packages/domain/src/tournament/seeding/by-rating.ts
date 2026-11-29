import { shuffle, type RandomSource } from '../../shared/random.js';
import type { SeededEntry } from '../format.js';
import type { EntryId } from '../ids.js';

/**
 * Descending rating, seeds 1..n. Procedure (vectors pin it): stable-sort by rating descending,
 * then for each group of equal ratings with 2+ members, in order of appearance (highest rating
 * first), replace the group by `shuffle(group, random)`. Groups of one draw nothing.
 */
export function seedByRating(
  entries: readonly { entryId: EntryId; rating: number }[],
  random: RandomSource,
): SeededEntry[] {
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
