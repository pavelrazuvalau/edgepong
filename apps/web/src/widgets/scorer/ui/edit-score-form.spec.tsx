import type { Result } from '@edgepong/domain';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../../../shared/i18n';
import type { ScoreEditTarget } from '../../../entities/match';
import { liveState, points } from '../../../test-utils/live-state';
import { EditScoreForm } from './edit-score-form';

const names = { A: 'Ann', B: 'Bob' };
type Apply = (target: ScoreEditTarget) => Promise<Result<void, string>>;

function form(
  events = points('A', 2),
  answer: Result<void, string> = { ok: true, value: undefined },
) {
  const onApply = vi.fn<Apply>(() => Promise.resolve(answer));
  const onDone = vi.fn();
  render(
    <EditScoreForm state={liveState(events)} names={names} onApply={onApply} onDone={onDone} />,
  );
  return { onApply, onDone };
}

const current = () => within(screen.getByRole('group', { name: /^Game \d+, in play$/ }));
const step = (name: string, dir: 'Increase' | 'Decrease', times = 1) => {
  const stepper = within(current().getByRole('group', { name }));
  for (let i = 0; i < times; i += 1) fireEvent.click(stepper.getByRole('button', { name: dir }));
};
const apply = () => fireEvent.click(screen.getByRole('button', { name: 'Apply score' }));

describe('EditScoreForm', () => {
  it('shows finished games read-only and the game in play with steppers from its score', () => {
    form([...points('A', 11), ...points('B', 3)]);
    const finished = screen.getByRole('list', { name: 'Finished games' });
    expect(within(finished).getByText('Game 1')).toBeInTheDocument();
    expect(within(finished).getByText('11 : 0')).toBeInTheDocument();
    expect(within(finished).queryByRole('button')).toBeNull();
    expect(current().getByRole('group', { name: 'Ann' })).toHaveTextContent('Ann0');
    expect(current().getByRole('group', { name: 'Bob' })).toHaveTextContent('Bob3');
  });

  it('applies the target: the finished games and the game in play', async () => {
    const { onApply, onDone } = form([]);
    step('Ann', 'Increase', 5);
    step('Bob', 'Increase', 3);
    apply();
    expect(onApply).toHaveBeenCalledWith({ games: [], current: [5, 3] });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('can close a game in the form (late start) and remove it again', () => {
    const { onApply } = form([]);
    step('Ann', 'Increase', 11);
    step('Bob', 'Increase', 8);
    fireEvent.click(screen.getByRole('button', { name: 'Game finished' }));
    const finished = screen.getByRole('list', { name: 'Finished games' });
    expect(within(finished).getByText('11 : 8')).toBeInTheDocument();
    expect(current().getByRole('group', { name: 'Ann' })).toHaveTextContent('Ann0');
    step('Bob', 'Increase', 2);
    apply();
    expect(onApply).toHaveBeenLastCalledWith({ games: [[11, 8]], current: [0, 2] });
    fireEvent.click(within(finished).getByRole('button', { name: 'Remove game 1' }));
    expect(screen.queryByText('11 : 8')).toBeNull();
  });

  it.each([
    ['lower-than-current', 'Use undo to remove points'],
    ['decides-match', 'Finish with the last point, or use Enter result'],
    ['finished-game-changed', 'A finished game cannot be changed here'],
    ['invalid-game', 'That score is not a possible game'],
    ['rejected', 'The score was not saved. Try again'],
  ])('shows the message for %s and stays open', async (error, message) => {
    const { onDone } = form(points('A', 2), { ok: false, error });
    step('Ann', 'Decrease');
    apply();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onDone).not.toHaveBeenCalled();
  });
});
