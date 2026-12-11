import type { Side } from '@edgepong/domain';
import { scoringPresets, type MatchRules, type ScoreEvent } from '@edgepong/domain/scoring';
import { describe, expect, it } from 'vitest';
import { wouldFinish } from './decisive';

const preset = scoringPresets.get('ittf-11');
if (!preset.ok) throw new Error('no ittf-11 preset');
const BO3: MatchRules = preset.value.rules(2);
const START: ScoreEvent = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } };
const point = (side: Side): ScoreEvent => ({ type: 'point.won', side });
const run = (side: Side, n: number): ScoreEvent[] => Array.from({ length: n }, () => point(side));

/** A at match point in a best of three: one game up, 10:0 in the second. */
const MATCH_POINT_A = [START, ...run('A', 11), ...run('A', 10)];

describe('wouldFinish', () => {
  it('returns the finished state with the winner for the match-point point', () => {
    const final = wouldFinish(BO3, MATCH_POINT_A, point('A'));
    expect(final?.status).toBe('finished');
    expect(final?.winner).toBe('A');
    expect(final?.games).toEqual([
      [11, 0],
      [11, 0],
    ]);
  });

  it('returns null for any other point', () => {
    expect(wouldFinish(BO3, MATCH_POINT_A, point('B'))).toBeNull();
    expect(wouldFinish(BO3, [START], point('A'))).toBeNull();
    // A game point that is not a match point ends a game, not the match.
    expect(wouldFinish(BO3, [START, ...run('A', 10)], point('A'))).toBeNull();
  });

  it('returns null for an undo', () => {
    expect(wouldFinish(BO3, MATCH_POINT_A, { type: 'event.undone' })).toBeNull();
  });

  it('returns the abandoned state for a retirement', () => {
    const final = wouldFinish(BO3, [START, ...run('B', 3)], {
      type: 'match.abandoned',
      reason: 'retired',
      winner: 'A',
    });
    expect(final?.status).toBe('abandoned');
    expect(final?.winner).toBe('A');
  });

  it('returns the finished state when a card awards the deciding penalty point', () => {
    // B warned and given one yellow-red (a penalty point to A): A one game up and 10:0 in the second.
    const before = [
      START,
      ...run('A', 11),
      { type: 'card.issued', side: 'B', card: 'yellow' } as const,
      { type: 'card.issued', side: 'B', card: 'yellow-red' } as const,
      ...run('A', 9),
    ];
    const final = wouldFinish(BO3, before, { type: 'card.issued', side: 'B', card: 'yellow-red' });
    expect(final?.status).toBe('finished');
    expect(final?.winner).toBe('A');
  });

  it('returns null for an event the rules reject', () => {
    expect(wouldFinish(BO3, [START], { type: 'event.undone' })).toBeNull();
  });
});
