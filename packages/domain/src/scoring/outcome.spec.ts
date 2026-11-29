import { describe, expect, it } from 'vitest';
import { isRatable, type MatchOutcome } from './outcome.js';

describe('isRatable', () => {
  const games = [[11, 5]] as const;

  it('is true for a played match', () => {
    expect(isRatable({ kind: 'played', winner: 'A', games })).toBe(true);
  });

  it('is false for retired, disqualified and walkover (ADR-0008)', () => {
    const unrated: readonly MatchOutcome[] = [
      { kind: 'retired', winner: 'A', games },
      { kind: 'disqualified', winner: 'B', games },
      { kind: 'walkover', winner: 'A' },
    ];
    for (const outcome of unrated) expect(isRatable(outcome)).toBe(false);
  });
});
