import type { Clock, IdGenerator } from '@edgepong/app-core';
import type { RandomSource } from '../../lib/random';

const hex = (value: number, digits: number): string => value.toString(16).padStart(digits, '0');

/**
 * Lower-case UUID v7 ids (RFC 9562 §5.7): the 48-bit Unix time in milliseconds from `clock`, the version 7, the
 * variant `10`, and 74 random bits from `random` (crypto-backed in the app, seeded in tests). Ids minted in the
 * same millisecond differ by their random bits, so they are unique but not ordered among themselves.
 */
export function uuidV7Ids(random: RandomSource, clock: Clock): IdGenerator {
  return {
    next() {
      const ms = clock.now();
      const high = Math.floor(ms / 2 ** 16) % 2 ** 32;
      const low = ms % 2 ** 16;
      const r1 = random.nextUint32();
      const r2 = random.nextUint32();
      const r3 = random.nextUint32();
      const version = 0x7000 | (r1 >>> 20);
      const variant = 0x8000 | ((r1 >>> 6) & 0x3fff);
      const node = hex(r2, 8) + hex(r3 >>> 16, 4);
      return `${hex(high, 8)}-${hex(low, 4)}-${hex(version, 4)}-${hex(variant, 4)}-${node}`;
    },
  };
}
