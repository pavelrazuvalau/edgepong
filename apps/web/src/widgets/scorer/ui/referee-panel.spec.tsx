import type { ScoreEvent } from '@edgepong/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import '../../../shared/i18n';
import { liveState, points } from '../../../test-utils/live-state';
import { RefereePanel, type RefereePanelProps } from './referee-panel';
import type { RefereeSheetProps } from './referee-sheet';

const names = { A: 'Ann', B: 'Bob' };

function panel(events: readonly ScoreEvent[] = points('A', 1)) {
  const onEvent = vi.fn<(event: ScoreEvent) => void>();
  const onDone = vi.fn();
  render(
    <RefereePanel
      state={liveState(events)}
      names={names}
      onEvent={onEvent}
      onDone={onDone}
      letCalled={false}
    />,
  );
  return { onEvent, onDone };
}

const section = (name: string) => within(screen.getByRole('region', { name }));

describe('RefereePanel', () => {
  it('has one section per player in table order', () => {
    panel([...points('A', 11), ...points('B', 0)]); // game 1 to Ann: ends change, Bob is on the left
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    expect(regions.slice(0, 2)).toEqual(['Bob', 'Ann']);
  });

  it('timeout sends timeout.taken for the player', () => {
    const { onEvent } = panel();
    fireEvent.click(section('Ann').getByRole('button', { name: 'Timeout' }));
    expect(onEvent).toHaveBeenCalledWith({ type: 'timeout.taken', side: 'A' });
  });

  it('timeout is disabled once used, and shows as a mark', () => {
    panel([...points('A', 1), { type: 'timeout.taken', side: 'B' }]);
    expect(section('Bob').getByRole('button', { name: 'Timeout' })).toBeDisabled();
    expect(section('Bob').getByText('Timeout', { selector: 'span' })).toBeInTheDocument();
    expect(section('Ann').getByRole('button', { name: 'Timeout' })).toBeEnabled();
  });

  it('offers Yellow first, then Yellow-red while fewer than two, and Red always', () => {
    const { onEvent } = panel();
    fireEvent.click(section('Ann').getByRole('button', { name: 'Yellow' }));
    expect(onEvent).toHaveBeenCalledWith({ type: 'card.issued', side: 'A', card: 'yellow' });
    expect(section('Ann').getByRole('button', { name: 'Red' })).toBeEnabled();
    expect(section('Ann').queryByRole('button', { name: 'Yellow-red' })).toBeNull();
  });

  it('after a yellow the next card reads Yellow-red; after two it is gone and Red stays', () => {
    panel([...points('A', 1), { type: 'card.issued', side: 'A', card: 'yellow' }]);
    expect(section('Ann').getByRole('button', { name: 'Yellow-red' })).toBeInTheDocument();
    expect(section('Ann').queryByRole('button', { name: 'Yellow' })).toBeNull();
    expect(section('Ann').getByText('Yellow card')).toBeInTheDocument(); // the received card as a mark
    expect(section('Bob').getByRole('button', { name: 'Yellow' })).toBeInTheDocument();
  });

  it('after two yellow-red cards only Red is left', () => {
    panel([
      ...points('A', 1),
      { type: 'card.issued', side: 'A', card: 'yellow' },
      { type: 'card.issued', side: 'A', card: 'yellow-red' },
      { type: 'card.issued', side: 'A', card: 'yellow-red' },
    ]);
    const ann = section('Ann');
    expect(ann.queryByRole('button', { name: /^Yellow/ })).toBeNull();
    expect(ann.getByRole('button', { name: 'Red' })).toBeInTheDocument();
    expect(ann.getAllByText('Yellow-red card')).toHaveLength(2);
  });

  it('Let sends let.called', () => {
    const { onEvent } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Let' }));
    expect(onEvent).toHaveBeenCalledWith({ type: 'let.called' });
  });

  it('Server is… asks who serves and sends server.corrected', () => {
    const { onEvent, onDone } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Server is…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Who serves next?' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Bob' }));
    expect(onEvent).toHaveBeenCalledWith({ type: 'server.corrected', server: 'B' });
    expect(onDone).toHaveBeenCalled();
  });

  it('Expedite asks whether the ball was in play; in play also logs the let for that rally', () => {
    const { onEvent } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Expedite' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Start expedite' })).getByRole('button', {
        name: 'Ball in play',
      }),
    );
    expect(onEvent.mock.calls.map(([e]) => e)).toEqual([
      { type: 'let.called' },
      { type: 'expedite.started', ballInPlay: true },
    ]);
  });

  it('Expedite between rallies sends only expedite.started; once on, the button says so', () => {
    const { onEvent } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Expedite' }));
    fireEvent.click(screen.getByRole('button', { name: 'Between rallies' }));
    expect(onEvent.mock.calls.map(([e]) => e)).toEqual([
      { type: 'expedite.started', ballInPlay: false },
    ]);
    panel([...points('A', 1), { type: 'expedite.started', ballInPlay: false }]);
    expect(screen.getByRole('button', { name: 'Expedite on' })).toBeDisabled();
  });

  it('Expedite is disabled once the game has reached its expedite threshold (18 points)', () => {
    panel([...points('A', 9), ...points('B', 8)]);
    expect(screen.getByRole('button', { name: 'Expedite' })).toBeEnabled();
    cleanup();
    panel([...points('A', 9), ...points('B', 9)]);
    expect(screen.getByRole('button', { name: 'Expedite' })).toBeDisabled();
  });

  it('the end-match dialog starts afresh each time it opens, with the left player preselected', () => {
    panel([...points('A', 11)]); // ends changed: Bob is on the left
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    let dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.getByRole('radio', { name: 'Bob' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(dialog.getByRole('radio', { name: 'Disqualified' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Ann' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.getByRole('radio', { name: 'Retired' })).toHaveAttribute('aria-checked', 'true');
    expect(dialog.getByRole('radio', { name: 'Bob' })).toHaveAttribute('aria-checked', 'true');
  });

  it('Retired / walkover… sends match.abandoned with the reason and the winner', () => {
    const { onEvent } = panel([]);
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Walkover' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Bob' }));
    fireEvent.click(dialog.getByRole('button', { name: 'End match' }));
    expect(onEvent).toHaveBeenCalledWith({
      type: 'match.abandoned',
      reason: 'walkover',
      winner: 'B',
    });
  });

  // Reg 3.7.5.1: a walkover is a match not played; once a rally is played the ending is a retirement.
  it.each([
    ['a point', points('B', 1)],
    ['a card', [{ type: 'card.issued', side: 'A', card: 'yellow' } as const]],
  ])('after %s the end-match dialog offers no Walkover', (_, events) => {
    panel(events);
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.queryByRole('radio', { name: 'Walkover' })).toBeNull();
    expect(dialog.getByRole('radio', { name: 'Retired' })).toBeInTheDocument();
    expect(dialog.getByRole('radio', { name: 'Disqualified' })).toBeInTheDocument();
  });

  // A let is a rally (Law 2.5): once the session has stored one, the match has been played.
  it('after a let the session stored the end-match dialog offers no Walkover, even at 0 : 0', () => {
    render(<RefereePanel state={liveState([])} names={names} onEvent={vi.fn()} letCalled />);
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.queryByRole('radio', { name: 'Walkover' })).toBeNull();
    expect(dialog.getByRole('radio', { name: 'Retired' })).toBeInTheDocument();
  });

  // A host that forgot the prop would offer Walkover after a let (audit D13): it is required, not defaulted.
  // Checked by `pnpm typecheck` (expectTypeOf does nothing at run time).
  it('requires letCalled on the panel and on the sheet', () => {
    expectTypeOf<Pick<RefereePanelProps, 'letCalled'>>().toEqualTypeOf<{ letCalled: boolean }>();
    expectTypeOf<Pick<RefereeSheetProps, 'letCalled'>>().toEqualTypeOf<{ letCalled: boolean }>();
  });

  it('before the first rally the end-match dialog offers Walkover', () => {
    panel([]);
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.getByRole('radio', { name: 'Walkover' })).toBeInTheDocument();
  });

  // Reg 3.5.2.8: a red card suspends play until the referee decides; the default is the disqualification.
  it('after a red card End match preselects Disqualified with the opponent of the carded player as winner', () => {
    const { onEvent } = panel([...points('B', 3), { type: 'card.issued', side: 'B', card: 'red' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.getByRole('radio', { name: 'Disqualified' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(dialog.getByRole('radio', { name: 'Ann' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(dialog.getByRole('button', { name: 'End match' }));
    expect(onEvent).toHaveBeenCalledWith({
      type: 'match.abandoned',
      reason: 'disqualified',
      winner: 'A',
    });
  });

  it('the red-card default stays editable', () => {
    const { onEvent } = panel([...points('A', 1), { type: 'card.issued', side: 'A', card: 'red' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    expect(dialog.getByRole('radio', { name: 'Bob' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(dialog.getByRole('radio', { name: 'Retired' }));
    fireEvent.click(dialog.getByRole('button', { name: 'End match' }));
    expect(onEvent).toHaveBeenCalledWith({
      type: 'match.abandoned',
      reason: 'retired',
      winner: 'B',
    });
  });

  // Law 2.14.2: players at the wrong ends change as soon as the error is discovered.
  it('Swap ends sends sides.swapped and closes the sheet; it is off while a red card suspends play', () => {
    const { onEvent, onDone } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Swap ends' }));
    expect(onEvent).toHaveBeenCalledWith({ type: 'sides.swapped' });
    expect(onDone).toHaveBeenCalled();
    cleanup();
    panel([...points('A', 1), { type: 'card.issued', side: 'A', card: 'red' }]);
    expect(screen.getByRole('button', { name: 'Swap ends' })).toBeDisabled();
  });

  it('reason Other ends the match without a winner', () => {
    const { onEvent } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'End the match' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Other' }));
    expect(dialog.queryByRole('radiogroup', { name: 'Winner' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'End match' }));
    expect(onEvent).toHaveBeenCalledWith({ type: 'match.abandoned', reason: 'other' });
  });

  it('has no point-reason buttons', () => {
    panel();
    const labels = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    for (const reason of [/rally/i, /fault/i, /obstruction/i, /double/i, /volley/i, /penalty/i]) {
      expect(labels.filter((l) => reason.test(l))).toEqual([]);
    }
    expect(screen.queryByRole('button', { name: /13 returns/i })).toBeNull();
  });
});
