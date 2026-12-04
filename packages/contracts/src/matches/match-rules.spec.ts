import { describe, expect, it } from 'vitest';
import { MatchRules } from './match-rules.js';

const bo5 = {
  gamesToWin: 3,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};

describe('MatchRules', () => {
  it('accepts ITTF best-of-five', () => {
    expect(MatchRules.safeParse(bo5).success).toBe(true);
  });
  it('accepts legacy 21-point rules', () => {
    expect(MatchRules.safeParse({ ...bo5, pointsPerGame: 21, servesPerTurn: 5 }).success).toBe(
      true,
    );
  });
  it('rejects winBy 3', () => {
    expect(MatchRules.safeParse({ ...bo5, winBy: 3 }).success).toBe(false);
  });
  it('rejects serves that do not match the points per game', () => {
    expect(MatchRules.safeParse({ ...bo5, servesPerTurn: 5 }).success).toBe(false);
    expect(MatchRules.safeParse({ ...bo5, pointsPerGame: 21 }).success).toBe(false);
  });
  it('rejects gamesToWin out of range and extra keys', () => {
    expect(MatchRules.safeParse({ ...bo5, gamesToWin: 5 }).success).toBe(false);
    expect(MatchRules.safeParse({ ...bo5, extra: 1 }).success).toBe(false);
  });
});
