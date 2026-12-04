import { describe, expect, it } from 'vitest';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { snakeGroups } from './snake.js';

const entries = (n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `e${i + 1}` as EntryId, seed: i + 1 }));
const seeds = (groups: SeededEntry[][]): number[][] => groups.map((g) => g.map((e) => e.seed));

describe('snakeGroups', () => {
  it('deals 12 entries into 3 groups in a snake', () => {
    expect(seeds(snakeGroups(entries(12), 3))).toEqual([
      [1, 6, 7, 12],
      [2, 5, 8, 11],
      [3, 4, 9, 10],
    ]);
  });

  it('gives the extra entry of 13 over 3 groups to group 1', () => {
    const groups = snakeGroups(entries(13), 3);
    expect(groups.map((g) => g.length)).toEqual([5, 4, 4]);
    expect(groups[0]?.map((e) => e.seed)).toEqual([1, 6, 7, 12, 13]);
  });

  it('orders by seed even when the input is shuffled, without mutating it', () => {
    const input = [...entries(4)].reverse();
    const copy = [...input];
    expect(seeds(snakeGroups(input, 2))).toEqual([
      [1, 4],
      [2, 3],
    ]);
    expect(input).toEqual(copy);
  });
});
