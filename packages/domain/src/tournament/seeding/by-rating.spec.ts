import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../shared/random.js';
import type { EntryId } from '../ids.js';
import { seedByRating } from './by-rating.js';

const id = (s: string): EntryId => s as EntryId;
const tied = [
  { entryId: id('a'), rating: 1500 },
  { entryId: id('b'), rating: 1500 },
];
const order = (seed: string): string[] =>
  seedByRating(tied, seededRandom(seed)).map((e) => e.entryId);

describe('seedByRating', () => {
  it('orders by descending rating with seeds 1..n', () => {
    const out = seedByRating(
      [
        { entryId: id('low'), rating: 1200 },
        { entryId: id('top'), rating: 1800 },
        { entryId: id('mid'), rating: 1500 },
      ],
      seededRandom('x'),
    );
    expect(out).toEqual([
      { entryId: 'top', seed: 1 },
      { entryId: 'mid', seed: 2 },
      { entryId: 'low', seed: 3 },
    ]);
  });

  it('draws equal ratings by lot, pinned for seed "lot-1" and "lot-2"', () => {
    expect(order('lot-1')).toEqual(['b', 'a']);
    expect(order('lot-2')).toEqual(['a', 'b']);
  });

  it('is repeatable for the same seed', () => {
    expect(order('lot-2')).toEqual(order('lot-2'));
  });

  it('shuffles each tie group in order of appearance, singletons draw nothing', () => {
    const entries = [
      { entryId: id('a'), rating: 1500 },
      { entryId: id('b'), rating: 1500 },
      { entryId: id('c'), rating: 1700 },
      { entryId: id('d'), rating: 1300 },
      { entryId: id('e'), rating: 1500 },
    ];
    const lone = seedByRating(entries.slice(2, 4), seededRandom('lot-1'));
    expect(lone.map((e) => e.entryId)).toEqual(['c', 'd']);
    const out = seedByRating(entries, seededRandom('lot-1')).map((e) => e.entryId);
    expect(out).toEqual(['c', 'e', 'b', 'a', 'd']);
  });

  it('returns an empty list for no entries', () => {
    expect(seedByRating([], seededRandom('x'))).toEqual([]);
  });

  it('draws nothing when all ratings are distinct', () => {
    let draws = 0;
    const counting = {
      nextInt: (): number => {
        draws += 1;
        return 0;
      },
    };
    seedByRating(
      [
        { entryId: id('a'), rating: 1500 },
        { entryId: id('b'), rating: 1600 },
        { entryId: id('c'), rating: 1400 },
      ],
      counting,
    );
    expect(draws).toBe(0);
  });

  it('consumes the random source highest tie group first', () => {
    const calls: number[] = [];
    const recording = {
      nextInt: (max: number): number => {
        calls.push(max);
        return 0;
      },
    };
    const entries = [
      { entryId: id('l1'), rating: 1500 },
      { entryId: id('l2'), rating: 1500 },
      { entryId: id('h1'), rating: 1700 },
      { entryId: id('h2'), rating: 1700 },
      { entryId: id('h3'), rating: 1700 },
    ];
    // nextInt(0) keeps shuffle a no-op swap with index 0: the high group (3) draws first.
    const out = seedByRating(entries, recording).map((e) => e.entryId);
    expect(calls).toEqual([3, 2, 2]);
    expect(out.slice(0, 3).sort()).toEqual(['h1', 'h2', 'h3']);
    expect(out.slice(3).sort()).toEqual(['l1', 'l2']);
  });

  it('does not mutate its input', () => {
    const entries = [
      { entryId: id('a'), rating: 1500 },
      { entryId: id('b'), rating: 1700 },
    ];
    const copy = entries.map((e) => ({ ...e }));
    seedByRating(entries, seededRandom('x'));
    expect(entries).toEqual(copy);
  });
});
