import type { MatchRules } from '@edgepong/domain/scoring';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { halves, openSheet, scorer, storedIs, tap } from '../../../test-utils/scorer-harness';

/** One game to 11 / to 21: the only game is the deciding game (Law 2.13.7: ends change at 5 / at 10). */
const BO1_11: MatchRules = {
  gamesToWin: 1,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};
const BO1_21: MatchRules = { ...BO1_11, pointsPerGame: 21, servesPerTurn: 5 };

describe('ScorerScreen: ends (Law 2.13.7, 2.14.2)', () => {
  it.each([
    { game: 'a game to 11', rules: BO1_11, at: 5 },
    { game: 'a game to 21', rules: BO1_21, at: 10 },
  ])(
    'in the deciding game of $game the halves change ends when a player reaches $at, not a point earlier',
    async ({ rules, at }) => {
      const s = await scorer(rules);
      tap('Ann', at - 1);
      await storedIs(s, [at - 1, 0]);
      expect(halves()).toEqual(['Ann', 'Bob']);
      tap('Ann');
      await storedIs(s, [at, 0]);
      // drawn from the folded state's left end, at once and without a game-end card
      await waitFor(() => expect(halves()).toEqual(['Bob', 'Ann']));
      expect((await s.stored()).state?.leftEnd).toBe('B');
      expect(screen.queryByRole('group', { name: /^Game to/ })).toBeNull();
    },
  );

  it('a one-game match shows no games chip on the net', async () => {
    await scorer(BO1_11);
    expect(screen.queryByTestId('games-left')).toBeNull();
    expect(screen.queryByTestId('games-right')).toBeNull();
  });

  it('a best of 3 shows the games chip on the net, 0 : 0 at the start', async () => {
    await scorer();
    expect(screen.getByTestId('games-left')).toHaveTextContent('0');
    expect(screen.getByTestId('games-right')).toHaveTextContent('0');
  });

  it('Swap ends in the referee sheet stores sides.swapped, the halves follow, and Undo swaps them back', async () => {
    const s = await scorer();
    tap('Ann', 2);
    await storedIs(s, [2, 0]);
    const sheet = await openSheet('Referee', 'Referee');
    fireEvent.click(sheet.getByRole('button', { name: 'Swap ends' }));
    await waitFor(async () => expect((await s.stored()).state?.leftEnd).toBe('B'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Referee' })).toBeNull());
    await waitFor(() => expect(halves()).toEqual(['Bob', 'Ann']));
    expect((await s.stored()).state?.current).toEqual([2, 0]);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect((await s.stored()).state?.leftEnd).toBe('A'));
    await waitFor(() => expect(halves()).toEqual(['Ann', 'Bob']));
    expect((await s.stored()).state?.current).toEqual([2, 0]);
  });
});
