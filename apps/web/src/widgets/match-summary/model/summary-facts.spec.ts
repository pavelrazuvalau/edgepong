import type { ScoreEvent } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import type { SummaryInput } from '../../../entities/match';
import { BO3, points } from '../../../test-utils/live-state';
import { overState } from '../../../test-utils/over-state';
import { scoreAfter, summaryFacts } from './summary-facts';

const BO5 = { ...BO3, gamesToWin: 3 } as const;

function input(events: readonly ScoreEvent[], over: Partial<SummaryInput> = {}): SummaryInput {
  return {
    names: { A: 'Anna', B: 'Igor' },
    leftSide: 'A',
    final: over.final ?? overState(BO3, events),
    rated: true,
    leagueId: 'league',
    players: { A: 'pa', B: 'pb' },
    confirm: () => Promise.resolve({ ok: true, value: { matchId: 'm' } }),
    back: () => undefined,
    ...over,
  };
}

/** A wins 11:8 and 11:9. */
const A_WINS: ScoreEvent[] = [
  ...points('B', 8),
  ...points('A', 11),
  ...points('B', 9),
  ...points('A', 11),
];

describe('summaryFacts', () => {
  it('puts names, games and the winner in table order', () => {
    const facts = summaryFacts(input(A_WINS));
    expect(facts.names).toEqual({ left: 'Anna', right: 'Igor' });
    expect(facts.winner).toBe('left');
    expect(facts.games).toEqual([
      { left: 11, right: 8, won: true, partial: false },
      { left: 11, right: 9, won: true, partial: false },
    ]);
    expect(facts.score).toEqual({ left: 2, right: 0 });
    expect(facts.reason).toBeNull();
    expect(facts.elo).toBe(true);
  });

  it('mirrors everything when A stands on the right', () => {
    const facts = summaryFacts(input(A_WINS, { leftSide: 'B' }));
    expect(facts.names).toEqual({ left: 'Igor', right: 'Anna' });
    expect(facts.winner).toBe('right');
    expect(facts.games[0]).toEqual({ left: 8, right: 11, won: true, partial: false });
    expect(facts.score).toEqual({ left: 0, right: 2 });
  });

  it('reads "1 : 3" when the right player wins a best of five', () => {
    const events = [...points('A', 11), ...points('B', 11), ...points('B', 11), ...points('B', 11)];
    const facts = summaryFacts(input([], { rated: false, final: overState(BO5, events) }));
    expect(facts.score).toEqual({ left: 1, right: 3 });
    expect(facts.winner).toBe('right');
    expect(facts.elo).toBe(false);
  });

  it('a retirement keeps the partial game, unmarked and not counted, and carries the reason', () => {
    const events: ScoreEvent[] = [
      ...points('A', 11),
      ...points('B', 3),
      { type: 'match.abandoned', reason: 'retired', winner: 'A' },
    ];
    const facts = summaryFacts(input(events));
    expect(facts.reason).toBe('retired');
    expect(facts.winner).toBe('left');
    expect(facts.games).toEqual([
      { left: 11, right: 0, won: true, partial: false },
      { left: 0, right: 3, won: false, partial: true },
    ]);
    expect(facts.score).toEqual({ left: 1, right: 0 });
    // only a match played to the end is rated (ADR-0008)
    expect(facts.elo).toBe(false);
  });

  it('"other" has no winner', () => {
    const facts = summaryFacts(
      input([...points('A', 4), { type: 'match.abandoned', reason: 'other' }]),
    );
    expect(facts.winner).toBeNull();
    expect(facts.reason).toBe('other');
    expect(facts.games).toEqual([{ left: 4, right: 0, won: false, partial: true }]);
  });

  it('scoreAfter counts the games revealed so far', () => {
    const facts = summaryFacts(input([...points('B', 11), ...points('A', 11), ...points('A', 11)]));
    expect(scoreAfter(facts, 0)).toEqual({ left: 0, right: 0 });
    expect(scoreAfter(facts, 1)).toEqual({ left: 0, right: 1 });
    expect(scoreAfter(facts, 3)).toEqual({ left: 2, right: 1 });
  });
});
