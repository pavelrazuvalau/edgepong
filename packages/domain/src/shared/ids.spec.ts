import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  isUuidV7,
  parseMatchId,
  parsePlayerId,
  UUID_V7,
  type MatchId,
  type PlayerId,
} from './ids.js';

const V7 = '0190a6e0-0000-7000-8000-000000000001';
const V4 = '0190a6e0-0000-4000-8000-000000000001';

describe('isUuidV7', () => {
  it('accepts a lower-case UUID v7', () => {
    expect(isUuidV7(V7)).toBe(true);
    expect(UUID_V7.test(V7)).toBe(true);
  });

  it.each([
    ['a v4 id', V4],
    ['an upper-case id', V7.toUpperCase()],
    ['an empty string', ''],
    ['a wrong variant', '0190a6e0-0000-7000-c000-000000000001'],
    ['surrounding text', ` ${V7}`],
  ])('rejects %s', (_name, s) => {
    expect(isUuidV7(s)).toBe(false);
  });
});

describe('parsePlayerId / parseMatchId', () => {
  it('brand a UUID v7', () => {
    const player = parsePlayerId(V7);
    const match = parseMatchId(V7);
    expect(player).toBe(V7);
    expect(match).toBe(V7);
    expectTypeOf(player).toEqualTypeOf<PlayerId | null>();
    expectTypeOf(match).toEqualTypeOf<MatchId | null>();
  });

  it.each([V4, V7.toUpperCase(), ''])('return null for %j', (s) => {
    expect(parsePlayerId(s)).toBeNull();
    expect(parseMatchId(s)).toBeNull();
  });
});
