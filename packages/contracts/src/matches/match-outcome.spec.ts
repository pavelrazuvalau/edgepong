import { describe, expect, it } from 'vitest';
import { GameScore, MatchOutcome } from './match-outcome.js';

describe('MatchOutcome', () => {
  it('accepts played, retired, disqualified and walkover', () => {
    const games = [
      [11, 5],
      [11, 7],
    ];
    expect(MatchOutcome.safeParse({ kind: 'played', winner: 'A', games }).success).toBe(true);
    expect(MatchOutcome.safeParse({ kind: 'retired', winner: 'B', games }).success).toBe(true);
    expect(MatchOutcome.safeParse({ kind: 'disqualified', winner: 'B', games: [] }).success).toBe(
      true,
    );
    expect(MatchOutcome.safeParse({ kind: 'walkover', winner: 'A' }).success).toBe(true);
  });
  it('rejects an unknown kind', () => {
    expect(MatchOutcome.safeParse({ kind: 'forfeit', winner: 'A', games: [] }).success).toBe(false);
  });
  it('rejects a negative or fractional score', () => {
    expect(MatchOutcome.safeParse({ kind: 'played', winner: 'A', games: [[-1, 11]] }).success).toBe(
      false,
    );
    expect(
      MatchOutcome.safeParse({ kind: 'played', winner: 'A', games: [[1.5, 11]] }).success,
    ).toBe(false);
  });
  it('rejects games on a walkover and a missing winner', () => {
    expect(MatchOutcome.safeParse({ kind: 'walkover', winner: 'A', games: [] }).success).toBe(
      false,
    );
    expect(MatchOutcome.safeParse({ kind: 'played', games: [] }).success).toBe(false);
  });
  it('GameScore is a pair', () => {
    expect(GameScore.safeParse([11, 9]).success).toBe(true);
    expect(GameScore.safeParse([11]).success).toBe(false);
    expect(GameScore.safeParse([1, 2, 3]).success).toBe(false);
  });
});
