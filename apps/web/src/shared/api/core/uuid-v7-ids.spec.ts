import { isUuidV7 } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { seededRandom, type RandomSource } from '../../lib/random';
import { uuidV7Ids } from './uuid-v7-ids';

const at = (ms: number) => ({ now: () => ms });
const zeros: RandomSource = { nextUint32: () => 0 };
const ones: RandomSource = { nextUint32: () => 0xffff_ffff };

describe('uuidV7Ids', () => {
  it('mints 1 000 unique ids in one millisecond, each a lower-case UUID v7', () => {
    const ids = uuidV7Ids(seededRandom(7), at(1_767_225_600_000));
    const minted = Array.from({ length: 1_000 }, () => ids.next());
    expect(new Set(minted).size).toBe(1_000);
    for (const id of minted) expect(isUuidV7(id)).toBe(true);
  });

  it('puts the 48-bit millisecond timestamp first (RFC 9562 §5.7)', () => {
    const id = uuidV7Ids(zeros, at(0x0123_4567_89ab)).next();
    expect(id).toBe('01234567-89ab-7000-8000-000000000000');
  });

  it('fills version 7 and variant 10 around all-ones random bits', () => {
    const id = uuidV7Ids(ones, at(0xffff_ffff_ffff)).next();
    expect(id).toBe('ffffffff-ffff-7fff-bfff-ffffffffffff');
  });

  it('orders ids by their clock', () => {
    let now = 1_000;
    const ids = uuidV7Ids(seededRandom(1), { now: () => now });
    const first = ids.next();
    now += 1;
    expect(ids.next() > first).toBe(true);
  });
});
