import { isUuidV7 } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { SequentialIds } from './sequential-ids.js';

describe('SequentialIds', () => {
  it('yields UUID v7-shaped ids with a counter as the time part', () => {
    const ids = new SequentialIds();
    expect([ids.next(), ids.next()]).toEqual([
      '00000000-0001-7000-8000-000000000000',
      '00000000-0002-7000-8000-000000000000',
    ]);
  });

  it('sorts ids in creation order and every id is a valid UUID v7', () => {
    const ids = new SequentialIds();
    const all = Array.from({ length: 70_000 }, () => ids.next());
    expect(all.every(isUuidV7)).toBe(true);
    expect([...all].sort()).toEqual(all);
    expect(new Set(all).size).toBe(all.length);
  });

  it('is deterministic: two generators yield the same sequence', () => {
    const [a, b] = [new SequentialIds(), new SequentialIds()];
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  });

  it('starts after a given counter: another device mints other ids', () => {
    const ids = new SequentialIds(0x1_0000);
    expect(ids.next()).toBe('00000001-0001-7000-8000-000000000000');
  });
});
