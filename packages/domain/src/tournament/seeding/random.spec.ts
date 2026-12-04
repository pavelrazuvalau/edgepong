import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../shared/random.js';
import type { EntryId } from '../ids.js';
import { seedRandom } from './random.js';

const ids = ['a', 'b', 'c', 'd', 'e'] as EntryId[];
const PINNED_DRAW_1 = ['d', 'e', 'c', 'a', 'b'];
const PINNED_DRAW_2 = ['d', 'c', 'b', 'e', 'a'];

describe('seedRandom', () => {
  it('is a seeded permutation with seeds 1..n, pinned for "draw-1"', () => {
    const out = seedRandom(ids, seededRandom('draw-1'));
    expect(out.map((e) => e.seed)).toEqual([1, 2, 3, 4, 5]);
    expect(out.map((e) => e.entryId)).toEqual(PINNED_DRAW_1);
    expect([...out.map((e) => e.entryId)].sort()).toEqual(ids);
  });

  it('differs for another seed and repeats for the same one', () => {
    const a = seedRandom(ids, seededRandom('draw-1')).map((e) => e.entryId);
    const b = seedRandom(ids, seededRandom('draw-2')).map((e) => e.entryId);
    expect(b).toEqual(PINNED_DRAW_2);
    expect(b).not.toEqual(a);
    expect(seedRandom(ids, seededRandom('draw-1')).map((e) => e.entryId)).toEqual(a);
  });

  it('does not mutate its input', () => {
    const copy = [...ids];
    seedRandom(ids, seededRandom('draw-1'));
    expect(ids).toEqual(copy);
  });
});
