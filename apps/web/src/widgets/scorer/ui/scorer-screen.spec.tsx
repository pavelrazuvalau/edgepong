import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setMediaMatches } from '../../../test-utils/match-media';
import { half, openSheet, scorer, storedIs, tap } from '../../../test-utils/scorer-harness';
import { REMOTE_QUERY } from '../model/layout';

async function editTo(games: [number, number][], current: [number, number]) {
  const form = await openSheet('Edit', 'Edit score');
  const add = (n: string, k: number) => {
    const group = within(
      within(form.getByRole('group', { name: /in play$/ })).getByRole('group', { name: n }),
    );
    for (let i = 0; i < k; i += 1) fireEvent.click(group.getByRole('button', { name: 'Increase' }));
  };
  for (const [a, b] of games) {
    add('Ann', a);
    add('Bob', b);
    fireEvent.click(form.getByRole('button', { name: 'Game finished' }));
  }
  add('Ann', current[0]);
  add('Bob', current[1]);
  fireEvent.click(form.getByRole('button', { name: 'Apply score' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit score' })).toBeNull());
}

describe('ScorerScreen', () => {
  it('tapping a half scores for that player and the serve moves after two points', async () => {
    const s = await scorer();
    expect(half('Ann')).toHaveAccessibleDescription('Score 0, 0 games won Serving');
    tap('Ann', 2);
    await storedIs(s, [2, 0]);
    await waitFor(() => expect(half('Ann')).toHaveAccessibleDescription('Score 2, 0 games won'));
    expect(half('Bob')).toHaveAccessibleDescription('Score 0, 0 games won Serving');
  });

  it('Undo removes the last point', async () => {
    const s = await scorer();
    tap('Ann');
    tap('Bob');
    await storedIs(s, [1, 1]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await storedIs(s, [1, 0]);
    await waitFor(() => expect(half('Bob')).toHaveAccessibleDescription(/^Score 0,/));
  });

  it('game end shows the overlay over an inert court; Next game swaps the halves and returns focus', async () => {
    const s = await scorer();
    tap('Ann', 11);
    const overlay = await screen.findByRole('group', { name: 'Game to Ann' });
    expect(overlay).toHaveTextContent('11 : 0');
    expect(overlay).toHaveTextContent('Change ends');
    expect(half('Ann').closest('[inert]')).not.toBeNull();
    const halves = () => screen.getAllByRole('button', { name: /^Point to/ });
    expect(halves().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Point to Ann',
      'Point to Bob',
    ]);
    expect((await s.stored()).state?.leftEnd).toBe('B');

    fireEvent.click(within(overlay).getByRole('button', { name: 'Next game' }));
    expect(screen.queryByRole('group', { name: 'Game to Ann' })).toBeNull();
    expect(halves().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Point to Bob',
      'Point to Ann',
    ]);
    expect(half('Ann').closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(halves()[0]);
  });

  it('a match ended during the game-end pause keeps the sides the court shows on the summary', async () => {
    const s = await scorer();
    tap('Ann', 11);
    await screen.findByRole('group', { name: 'Game to Ann' }); // the old ends: Ann still on the left
    expect((await s.stored()).state?.leftEnd).toBe('B');
    const sheet = await openSheet('Referee', 'Referee');
    fireEvent.click(sheet.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'End the match' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Bob' }));
    fireEvent.click(dialog.getByRole('button', { name: 'End match' }));
    await waitFor(() => expect(s.onFinished).toHaveBeenCalledTimes(1));
    expect(s.onFinished.mock.calls[0]?.[0]).toMatchObject({
      leftSide: 'A',
      final: { status: 'abandoned', winner: 'B' },
    });
  });

  it('a refused action shows why and keeps the score', async () => {
    await scorer();
    const sheet = await openSheet('Referee', 'Referee');
    fireEvent.click(
      within(sheet.getByRole('region', { name: 'Ann' })).getByRole('button', { name: 'Timeout' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A timeout is allowed only after the first rally of a game',
    );
  });

  it('a timeout is disabled once used', async () => {
    const s = await scorer();
    tap('Ann');
    await storedIs(s, [1, 0]);
    const ann = within(
      (await openSheet('Referee', 'Referee')).getByRole('region', { name: 'Ann' }),
    );
    fireEvent.click(ann.getByRole('button', { name: 'Timeout' }));
    await waitFor(() => expect(ann.getByRole('button', { name: 'Timeout' })).toBeDisabled());
    expect((await s.stored()).state?.timeoutsUsed).toEqual({ A: true, B: false });
  });

  it('after a yellow card the next card button reads Yellow-red, and the mark shows on the court', async () => {
    const s = await scorer();
    const ann = within(
      (await openSheet('Referee', 'Referee')).getByRole('region', { name: 'Ann' }),
    );
    fireEvent.click(ann.getByRole('button', { name: 'Yellow' }));
    expect(await ann.findByRole('button', { name: 'Yellow-red' })).toBeInTheDocument();
    expect((await s.stored()).state?.cards.A.warned).toBe(true);
  });

  it('the expedite counter awards the point to the receiver after 13 returns', async () => {
    const s = await scorer();
    const sheet = await openSheet('Referee', 'Referee');
    fireEvent.click(sheet.getByRole('button', { name: 'Expedite' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Between rallies' }));
    const ret = await screen.findByRole('button', { name: 'Return by Bob' });
    for (let i = 0; i < 13; i += 1) fireEvent.click(ret);
    await storedIs(s, [0, 1]);
    expect(s.append).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        events: [
          expect.objectContaining({
            event: { type: 'point.won', side: 'B', reason: 'expedite-13-returns' },
          }),
        ],
      }),
    );
  });

  it('the edit form turns 5:3 into 8 stored points in one append', async () => {
    const s = await scorer();
    await editTo([], [5, 3]);
    await storedIs(s, [5, 3]);
    expect(s.append).toHaveBeenCalledTimes(1);
    const input = s.append.mock.calls[0]?.[1] as { events: readonly unknown[] } | undefined;
    expect(input?.events).toHaveLength(8);
  });

  it('a target below the score shows the undo message and stores nothing', async () => {
    const s = await scorer();
    tap('Ann', 2);
    await storedIs(s, [2, 0]);
    const form = await openSheet('Edit', 'Edit score');
    const ann = within(
      within(form.getByRole('group', { name: /in play$/ })).getByRole('group', { name: 'Ann' }),
    );
    fireEvent.click(ann.getByRole('button', { name: 'Decrease' }));
    fireEvent.click(form.getByRole('button', { name: 'Apply score' }));
    expect(await form.findByRole('alert')).toHaveTextContent('Use undo to remove points');
    expect((await s.stored()).state?.current).toEqual([2, 0]);
  });

  it('the decisive point calls onFinished, stores nothing as finished, and Back continues the same session', async () => {
    const s = await scorer();
    await editTo([[11, 0]], [10, 0]);
    await storedIs(s, [10, 0]);
    expect(screen.queryByRole('group', { name: /^Game to/ })).toBeNull(); // an edit shows no game end
    tap('Ann');
    await waitFor(() => expect(s.onFinished).toHaveBeenCalledTimes(1));
    const summary = s.onFinished.mock.calls[0]?.[0];
    expect(summary).toMatchObject({
      names: { A: 'Ann', B: 'Bob' },
      leftSide: 'B',
      rated: true,
      leagueId: s.leagueId,
      players: { A: s.a, B: s.b },
      final: {
        status: 'finished',
        winner: 'A',
        games: [
          [11, 0],
          [11, 0],
        ],
      },
    });
    const stored = await s.stored();
    expect(stored.status).toBe('live');
    expect(stored.state?.current).toEqual([10, 0]);
    expect(half('Ann')).toBeInTheDocument(); // the scorer stays mounted

    act(() => summary?.back());
    tap('Bob');
    await storedIs(s, [10, 1]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await storedIs(s, [10, 0]);
    expect(s.onFinished).toHaveBeenCalledTimes(1);
  });

  it('confirm from the summary saves the match', async () => {
    const s = await scorer();
    await editTo([[11, 0]], [10, 0]);
    tap('Ann');
    await waitFor(() => expect(s.onFinished).toHaveBeenCalled());
    const summary = s.onFinished.mock.calls[0]?.[0];
    await act(async () => {
      expect((await summary?.confirm())?.ok).toBe(true);
    });
    expect((await s.stored()).status).toBe('finished');
  });

  it('a card whose penalty point ends the match closes the referee sheet and calls onFinished', async () => {
    const s = await scorer();
    await editTo([[11, 0]], [10, 0]);
    await storedIs(s, [10, 0]);
    const sheet = await openSheet('Referee', 'Referee');
    const bob = within(sheet.getByRole('region', { name: 'Bob' }));
    fireEvent.click(bob.getByRole('button', { name: 'Yellow' }));
    fireEvent.click(await bob.findByRole('button', { name: 'Yellow-red' }));
    await waitFor(() => expect(s.onFinished).toHaveBeenCalledTimes(1));
    expect(s.onFinished.mock.calls[0]?.[0].final).toMatchObject({
      status: 'finished',
      winner: 'A',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await s.stored()).status).toBe('live');
  });

  it('after a let called from the sheet, End match offers Retired, not Walkover', async () => {
    const s = await scorer();
    let sheet = await openSheet('Referee', 'Referee');
    fireEvent.click(sheet.getByRole('button', { name: 'Let' }));
    await waitFor(() => expect(s.append).toHaveBeenCalledTimes(1));
    const appended = s.append.mock.results[0]?.value as Promise<{ ok: boolean }> | undefined;
    await act(async () => expect((await appended)?.ok).toBe(true));
    sheet = within(screen.getByRole('dialog', { name: 'Referee' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Retired / walkover…' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'End the match' }));
    expect(dialog.queryByRole('radio', { name: 'Walkover' })).toBeNull();
    expect(dialog.getByRole('radio', { name: 'Retired' })).toBeInTheDocument();
  });

  it('a held decision removes an animated referee sheet at once: no modal is left over the summary', async () => {
    const s = await scorer(undefined, { motion: true });
    await editTo([[11, 0]], [10, 0]);
    await storedIs(s, [10, 0]);
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    const sheet = await openSheet('Referee', 'Referee');
    const bob = within(sheet.getByRole('region', { name: 'Bob' }));
    fireEvent.click(bob.getByRole('button', { name: 'Yellow' }));
    fireEvent.click(await bob.findByRole('button', { name: 'Yellow-red' }));
    await waitFor(() => expect(s.onFinished).toHaveBeenCalledTimes(1));
    // an exit animation still running would keep the page inert under the summary (focus, taps)
    expect(document.querySelector('dialog[open]')).toBeNull();
  });

  it('a let restarts the expedite return count', async () => {
    await scorer();
    fireEvent.click(screen.getByRole('button', { name: 'Referee' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Referee' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Expedite' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Between rallies' }));
    const ret = await screen.findByRole('button', { name: 'Return by Bob' });
    fireEvent.click(ret);
    fireEvent.click(ret);
    expect(screen.getByText('2 of 13')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Referee' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Referee' })).getByRole('button', {
        name: 'Let',
      }),
    );
    await waitFor(() => expect(screen.getByText('0 of 13')).toBeInTheDocument());
  });

  it('phone: the referee is a sheet behind a button; remote: a permanent column', async () => {
    await scorer();
    expect(screen.getByRole('button', { name: 'Referee' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Referee' })).toBeNull();
    act(() => setMediaMatches(REMOTE_QUERY, true));
    const column = await screen.findByRole('complementary', { name: 'Referee' });
    expect(within(column).getByRole('heading', { level: 2, name: 'Referee' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Referee' })).toBeNull();
    expect(within(column).getByRole('region', { name: 'Ann' })).toBeInTheDocument();
    expect(within(column).getByRole('button', { name: 'Let' })).toBeInTheDocument();
  });
});
