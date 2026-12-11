import { appError } from '@edgepong/app-core';
import type { Result } from '@edgepong/domain';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../shared/i18n';
import type { ScoreEditTarget } from '../../../entities/match';
import type { ApplyEditError } from '../../../features/score-match';
import { liveState, points } from '../../../test-utils/live-state';
import { EditScoreForm } from './edit-score-form';

const names = { A: 'Ann', B: 'Bob' };
type Apply = (target: ScoreEditTarget) => Promise<Result<void, ApplyEditError>>;

function form(
  events = points('A', 2),
  answer: Result<void, ApplyEditError> | Error = { ok: true, value: undefined },
) {
  const onApply = vi.fn<Apply>(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer),
  );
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

afterEach(() => {
  vi.unstubAllGlobals();
});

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
    ['not-live', 'The match is not in play'],
  ] as const)('shows the message for %s and stays open', async (error, message) => {
    const { onDone } = form(points('A', 2), { ok: false, error });
    step('Ann', 'Decrease');
    apply();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('a refusal before any point was stored says why, and Apply can be tried again', async () => {
    const error = appError('MATCH_NOT_LIVE', { matchId: 'm', status: 'voided' });
    const { onApply } = form(points('A', 2), {
      ok: false,
      error: { kind: 'rejected', applied: 0, total: 3, error },
    });
    step('Ann', 'Increase', 3);
    apply();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The score was not saved: The match is no longer in play: it was ended or voided elsewhere',
    );
    expect(screen.getByRole('button', { name: 'Apply score' })).not.toHaveAttribute('aria-busy');
    apply();
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('a refusal part-way says how much of the score was saved', async () => {
    const error = appError('CONCURRENT_MODIFICATION', { conflicts: [] });
    form(points('A', 2), {
      ok: false,
      error: { kind: 'rejected', applied: 100, total: 140, error },
    });
    step('Ann', 'Increase', 3);
    apply();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only 100 of the 140 points were saved: The match changed meanwhile. Try again',
    );
  });

  it.each([
    [0, "The score was not saved: The device's storage failed. Try again"],
    [100, "Only 100 of the 140 points were saved: The device's storage failed. Try again"],
  ])(
    'a storage failure after %i stored points is reported and says how much was saved',
    async (applied, message) => {
      const report = vi.fn();
      vi.stubGlobal('reportError', report);
      const thrown = new Error('disk full');
      const { onDone } = form(points('A', 2), {
        ok: false,
        error: { kind: 'threw', applied, total: 140, thrown },
      });
      step('Ann', 'Increase', 3);
      apply();
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(report).toHaveBeenCalledExactlyOnceWith(thrown);
      expect(onDone).not.toHaveBeenCalled();
    },
  );

  it('an apply that throws is reported, said, and leaves the button usable', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const { onApply, onDone } = form(points('A', 2), new Error('disk full'));
    step('Ann', 'Increase');
    apply();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The score was not saved: The device's storage failed. Try again",
    );
    expect(report).toHaveBeenCalledWith(new Error('disk full'));
    expect(screen.getByRole('button', { name: 'Apply score' })).not.toHaveAttribute('aria-busy');
    expect(onDone).not.toHaveBeenCalled();
    apply();
    expect(onApply).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(2));
  });
});
