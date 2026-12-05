import { shuffle, type RandomSource } from '../../shared/random.js';
import type { SeededEntry } from '../format.js';
import type { EntryId } from '../ids.js';

/**
 * A seeded permutation, seeds 1..n. The result depends on the input order (the shuffle permutes
 * positions): for the same field to give the same draw whatever order its entries were added in,
 * the caller sorts the entries first (`app-core` sorts by `playerId`).
 */
export function seedRandom(
  entries: readonly EntryId[],
  random: RandomSource,
): readonly SeededEntry[] {
  return shuffle(entries, random).map((entryId, i) => ({ entryId, seed: i + 1 }));
}
