import { appError } from '@edgepong/app-core';
import type { ScoreEvent } from '@edgepong/contracts';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SummaryInput } from '../../../entities/match';
import { BO3, points } from '../../../test-utils/live-state';
import { overState } from '../../../test-utils/over-state';
import { frameAt } from '../model/summary-frame';
import { summaryFacts } from '../model/summary-facts';
import { SummaryView } from './summary-view';

const BO5 = { ...BO3, gamesToWin: 3 } as const;

function facts(rules: typeof BO3, events: readonly ScoreEvent[], rated = true) {
  const input: SummaryInput = {
    names: { A: 'Anna', B: 'Igor' },
    leftSide: 'A',
    final: overState(rules, events),
    rated,
    leagueId: 'league',
    players: { A: 'pa', B: 'pb' },
    confirm: () => Promise.resolve({ ok: true, value: { matchId: 'm' } }),
    back: () => undefined,
  };
  return summaryFacts(input);
}

const handlers = () => ({
  onConfirm: vi.fn(),
  onBack: vi.fn(),
  onPlayAgain: vi.fn(),
  onBackToLeague: vi.fn(),
  onSkip: vi.fn(),
});

const score = () => screen.getByTestId('summary-score').textContent?.replace(/\s+/g, ' ').trim();

describe('SummaryView', () => {
  it('reads "1 : 3" in table order when the right player wins', () => {
    const f = facts(BO5, [
      ...points('A', 11),
      ...points('B', 11),
      ...points('B', 11),
      ...points('B', 11),
    ]);
    render(<SummaryView facts={f} frame={frameAt(f, 'decision')} on={handlers()} />);
    expect(score()).toBe('1 : 3');
    expect(screen.getByTestId('winner-name')).toHaveTextContent('Igor');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '11:0winner lost the game',
      '0:11won by the winner',
      '0:11won by the winner',
      '0:11won by the winner',
    ]);
  });

  it('a retirement shows the reason under the score', () => {
    const f = facts(BO3, [
      ...points('A', 11),
      ...points('B', 3),
      { type: 'match.abandoned', reason: 'retired', winner: 'A' },
    ]);
    render(<SummaryView facts={f} frame={frameAt(f, 'decision')} on={handlers()} />);
    expect(screen.getByText('Igor retired')).toBeInTheDocument();
    expect(screen.getByTestId('winner-name')).toHaveTextContent('Anna');
  });

  it('"other" shows no winner', () => {
    const f = facts(BO3, [...points('A', 3), { type: 'match.abandoned', reason: 'other' }]);
    render(<SummaryView facts={f} frame={frameAt(f, 'decision')} on={handlers()} />);
    expect(screen.getByText('Ended without a result')).toBeInTheDocument();
    expect(screen.queryByTestId('winner-name')).toBeNull();
  });

  it('a failed save shows the error with the decision buttons', () => {
    const f = facts(BO3, [...points('A', 22)]);
    const frame = {
      ...frameAt(f, 'decision'),
      error: appError('CONCURRENT_MODIFICATION', { conflicts: [] }),
    };
    render(<SummaryView facts={f} frame={frame} on={handlers()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The result was not saved');
    expect(screen.getByRole('button', { name: 'Confirm result' })).toBeInTheDocument();
  });

  it('a click on the actions never reaches the skip handler', () => {
    const f = facts(BO3, [...points('A', 22)]);
    const on = handlers();
    render(<SummaryView facts={f} frame={frameAt(f, 'decision')} on={on} />);
    screen.getByRole('button', { name: 'Confirm result' }).click();
    expect(on.onConfirm).toHaveBeenCalledTimes(1);
    expect(on.onSkip).not.toHaveBeenCalled();
  });

  it('marks how the story and the Elo beat ended (for the browser test)', () => {
    const f = facts(BO3, [...points('A', 22)]);
    const frame = { ...frameAt(f, 'decision'), storyEnd: 'skipped' as const };
    render(<SummaryView facts={f} frame={frame} on={handlers()} />);
    const region = screen.getByRole('region', { name: 'Match result' });
    expect(region).toHaveAttribute('data-story-end', 'skipped');
    expect(region).not.toHaveAttribute('data-elo-end');
  });

  it('the final announcement carries the rating change', () => {
    const f = facts(BO3, [...points('A', 22)]);
    const elo = {
      left: { before: 1500, after: 1512, delta: 12 },
      right: { before: 1500, after: 1488, delta: -12 },
    };
    render(<SummaryView facts={f} frame={frameAt(f, 'final', elo)} on={handlers()} />);
    expect(screen.getByText('Result saved. Anna up 12, Igor down 12')).toHaveClass('sr-only');
  });
});
