import { shuffle, type RandomSource } from '../../shared/random.js';
import type { SeededEntry } from '../format.js';
import type { EntryId } from '../ids.js';

export function seedRandom(entries: readonly EntryId[], random: RandomSource): SeededEntry[] {
  return shuffle(entries, random).map((entryId, i) => ({ entryId, seed: i + 1 }));
}
