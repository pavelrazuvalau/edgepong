import { describe, expect, it } from 'vitest';
import { bergerRounds } from './berger.js';

const key = (a: number, b: number): string => `${Math.min(a, b)}-${Math.max(a, b)}`;

describe('bergerRounds', () => {
  it('builds 3 rounds of 2 matches for 4 players', () => {
    const rounds = bergerRounds(4, null);
    expect(rounds).toHaveLength(3);
    expect(rounds.every((r) => r.length === 2)).toBe(true);
  });

  it.each([2, 3, 4, 5, 6, 7, 8])('size %i: every pair once, nobody twice per round', (size) => {
    const rounds = bergerRounds(size, null);
    const pairs = rounds.flat().map(([a, b]) => key(a, b));
    expect(new Set(pairs).size).toBe((size * (size - 1)) / 2);
    expect(pairs).toHaveLength((size * (size - 1)) / 2);
    for (const round of rounds) {
      const players = round.flat();
      expect(new Set(players).size).toBe(players.length);
      expect(players.every((p) => p >= 1 && p <= size)).toBe(true);
    }
  });

  it.each([3, 5, 7])('size %i: each player sits out exactly once', (size) => {
    const rounds = bergerRounds(size, null);
    expect(rounds).toHaveLength(size);
    for (let p = 1; p <= size; p += 1) {
      expect(rounds.filter((r) => !r.flat().includes(p))).toHaveLength(1);
    }
  });

  it('puts [2,3] in the last round when two qualify (Reg 3.7.5.5)', () => {
    const last = bergerRounds(4, [2, 3]).at(-1) ?? [];
    expect(last.map(([a, b]) => key(a, b))).toContain('2-3');
  });

  it('puts [1,2] in the last round when one qualifies', () => {
    const last = bergerRounds(4, [1, 2]).at(-1) ?? [];
    expect(last.map(([a, b]) => key(a, b))).toContain('1-2');
  });

  it.each([3, 4, 5, 6, 7, 8])('size %i: last-round pair holds for every q', (size) => {
    for (let q = 1; q + 1 <= size; q += 1) {
      const rounds = bergerRounds(size, [q, q + 1]);
      expect(rounds.at(-1)?.map(([a, b]) => key(a, b))).toContain(key(q, q + 1));
      expect(new Set(rounds.flat().map(([a, b]) => key(a, b))).size).toBe((size * (size - 1)) / 2);
    }
  });

  it('is deterministic', () => {
    expect(bergerRounds(6, [2, 3])).toEqual(bergerRounds(6, [2, 3]));
  });

  it('returns no rounds for fewer than 2 players', () => {
    expect(bergerRounds(1, null)).toEqual([]);
  });
});
