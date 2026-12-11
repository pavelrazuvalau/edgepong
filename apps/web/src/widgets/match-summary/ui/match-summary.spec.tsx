import { appError } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import { err } from '@edgepong/domain';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animateSpy, reducedMotion, resetMotionSpy } from '../../../test-utils/motion-spy';

vi.mock(
  '../../../shared/ui/motion/use-reduced-motion',
  async () => (await import('../../../test-utils/motion-spy')).reducedMotionModule,
);
vi.mock('motion/react', async (importOriginal) =>
  (await import('../../../test-utils/motion-spy')).withAnimateSpy(
    await importOriginal<typeof import('motion/react')>(),
  ),
);

import { BO3, points } from '../../../test-utils/live-state';
import { overState } from '../../../test-utils/over-state';
import {
  renderSummary,
  summaryWorld,
  type World,
  type WorldOptions,
} from '../../../test-utils/summary-world';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  resetMotionSpy();
});

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

const world = (options: WorldOptions = {}) => summaryWorld(createInMemoryStore(), options);
/**
 * Moves the fake clock in small steps, each in its own act(): React renders and runs effects between steps, so a
 * beat scheduled by an effect (the Elo beat after the save) runs within the same advance, as in real time.
 */
async function advance(ms: number) {
  const STEP = 10;
  for (let t = 0; t < ms; t += STEP) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(STEP, ms - t)));
  }
  if (ms === 0) await act(() => vi.advanceTimersByTimeAsync(0));
}
const shownChips = () =>
  screen
    .getAllByRole('listitem', { hidden: true })
    .filter((li) => li.getAttribute('aria-hidden') !== 'true');
const confirmButton = () => screen.queryByRole('button', { name: 'Confirm result' });
const stage = () => screen.getByRole('region', { name: 'Match result' });
const score = () => screen.getByTestId('summary-score').textContent?.replace(/\s+/g, ' ').trim();

/** Plays the whole story (well past its last beat). */
const playStory = () => advance(5_000);

describe('MatchSummary: the story', () => {
  it('chips appear one per beat with a score tick, then the decision buttons', async () => {
    const w = await world();
    renderSummary(w);
    expect(shownChips()).toHaveLength(0);
    expect(score()).toBe('0 : 0');
    expect(confirmButton()).toBeNull();
    await advance(250);
    expect(shownChips()).toHaveLength(1);
    expect(score()).toBe('1 : 0');
    await advance(230);
    expect(shownChips()).toHaveLength(2);
    expect(score()).toBe('2 : 0');
    expect(confirmButton()).toBeNull();
    await playStory();
    expect(confirmButton()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to scoring' })).toBeInTheDocument();
    expect(confirmButton()).toHaveFocus();
    expect(w.confirm).not.toHaveBeenCalled();
  });

  it('the winner shot plays over the net (animations start) while the story runs', async () => {
    const w = await world();
    renderSummary(w);
    await playStory();
    expect(screen.getByTestId('winner-name')).toHaveTextContent('Ann');
    // net, ball arc, ring, ball fly-off, the loser flinching
    expect(animateSpy.mock.calls.length).toBeGreaterThanOrEqual(5);
  });

  it('the shot is mirrored for a winner on the right: the ball leaves past the left edge', async () => {
    const flyOff = async (leftSide: 'A' | 'B') => {
      animateSpy.mockClear();
      const w = await world({ leftSide });
      const view = renderSummary(w);
      await advance(1_600);
      const ball = screen.getByTestId('shot-ball');
      const moves = animateSpy.mock.calls.filter(([el]) => el === ball);
      view.unmount();
      // the arc (three keyframes), then the fly-off to the edge (two)
      expect(moves).toHaveLength(2);
      return (moves[1]?.[1] as { x: number[] }).x[1];
    };
    expect(await flyOff('A')).toBeGreaterThan(0);
    expect(await flyOff('B')).toBeLessThan(0);
  });

  it('a tap during the story shows the buttons at once and does not confirm', async () => {
    const w = await world();
    renderSummary(w);
    await advance(250);
    fireEvent.click(stage());
    await advance(0);
    expect(shownChips()).toHaveLength(2);
    expect(score()).toBe('2 : 0');
    expect(confirmButton()).toBeInTheDocument();
    fireEvent.click(stage());
    await advance(5_000);
    expect(w.confirm).not.toHaveBeenCalled();
    expect(confirmButton()).toBeInTheDocument();
  });
});

describe('MatchSummary: confirm, saving, Elo, final', () => {
  it('Confirm → saving → Elo from playerHistory → Play again / Back to league', async () => {
    const w = await world();
    const view = renderSummary(w);
    await playStory();
    const button = confirmButton()!;
    // a double tap: both clicks land before React re-renders
    act(() => {
      button.click();
      button.click();
    });
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    expect(confirmButton()).toBeNull();
    await advance(400);
    // the loader stays at least one bounce
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    await advance(5_000);
    expect(w.confirm).toHaveBeenCalledTimes(1);

    const ann = (await w.history(w.input.players.A)).entries.find((e) => e.matchId === w.matchId);
    const bob = (await w.history(w.input.players.B)).entries.find((e) => e.matchId === w.matchId);
    expect(ann && bob).toBeTruthy();
    const elo = screen.getByRole('group', { name: 'Rating change' });
    expect(within(elo).getByRole('img', { name: `up ${ann!.delta}` })).toHaveTextContent(
      `▲${ann!.delta}`,
    );
    expect(within(elo).getByRole('img', { name: `down ${-bob!.delta}` })).toBeInTheDocument();
    expect(elo).toHaveTextContent(`${ann!.before} → ${ann!.after}`);
    expect(elo).toHaveTextContent(`${bob!.before} → ${bob!.after}`);

    const again = screen.getByRole('button', { name: 'Play again' });
    expect(again).toHaveFocus();
    fireEvent.click(again);
    fireEvent.click(screen.getByRole('button', { name: 'Back to league' }));
    expect(view.onPlayAgain).toHaveBeenCalledTimes(1);
    expect(view.onBackToLeague).toHaveBeenCalledTimes(1);
  });

  it('a tap during the Elo beat skips to the final actions', async () => {
    const w = await world();
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    // the loader (650 ms), the ball pops away (250 ms), then the Elo block slides in
    await advance(1_000);
    expect(screen.getByRole('group', { name: 'Rating change' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
    fireEvent.click(stage());
    await advance(0);
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  });

  it('confirm failure keeps the decision', async () => {
    const w = await world({
      confirm: () =>
        Promise.resolve({
          ok: false,
          error: { code: 'CONCURRENT_MODIFICATION', details: {} },
        } as never),
    });
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The result was not saved. The match changed meanwhile. Try again',
    );
    expect(confirmButton()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Back to scoring' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Rating change' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
    // a second try is possible
    fireEvent.click(confirmButton()!);
    expect(w.confirm).toHaveBeenCalledTimes(2);
  });

  it('a confirm that throws is shown the same way, and the error is reported', async () => {
    const reported: unknown[] = [];
    const listener = (event: ErrorEvent) => {
      event.preventDefault();
      reported.push(event.error);
    };
    window.addEventListener('error', listener);
    const w = await world({ confirm: () => Promise.reject(new Error('disk full')) });
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The result was not saved. The device's storage failed. Try again",
    );
    expect(confirmButton()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
    window.removeEventListener('error', listener);
    expect(reported).toEqual([new Error('disk full')]);
  });

  it('a permanent refusal says why and offers no pointless Confirm', async () => {
    const w = await world({
      confirm: () =>
        Promise.resolve(err(appError('MATCH_NOT_LIVE', { matchId: 'm', status: 'voided' }))),
    });
    const view = renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The result was not saved. The match is no longer in play: it was ended or voided elsewhere',
    );
    expect(confirmButton()).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to scoring' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Back to league' }));
    expect(view.onBackToLeague).toHaveBeenCalledTimes(1);
    expect(w.confirm).toHaveBeenCalledTimes(1);
  });

  it('a code without its own message is shown with the code', async () => {
    const w = await world({
      confirm: () => Promise.resolve(err(appError('RULES_INVALID', { field: 'winBy' }))),
    });
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    expect(screen.getByRole('alert')).toHaveTextContent('The result was not saved (RULES_INVALID)');
    expect(confirmButton()).toBeNull();
  });

  it('a refused Elo read is reported and said, not promised for the league table', async () => {
    const reported: unknown[] = [];
    const listener = (event: ErrorEvent) => {
      event.preventDefault();
      reported.push(event.error);
    };
    window.addEventListener('error', listener);
    const w = await world();
    vi.spyOn(w.core.rating, 'playerHistory').mockResolvedValue(
      err(appError('LEAGUE_NOT_FOUND', { leagueId: 'gone' })),
    );
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    window.removeEventListener('error', listener);
    expect(screen.getByText('The rating change could not be read')).toBeInTheDocument();
    expect(screen.queryByText('The rating change will show in the league table')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
    expect(reported).toHaveLength(2); // both players' histories
    expect(String(reported[0])).toMatch(/LEAGUE_NOT_FOUND/);
  });

  it('a save refused after the summary closed leaves a trace (reported)', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    let answer: (r: Awaited<ReturnType<World['input']['confirm']>>) => void = () => undefined;
    const w = await world({ confirm: () => new Promise((resolve) => (answer = resolve)) });
    const view = renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    view.unmount();
    answer(err(appError('MATCH_DELETED', { matchId: w.matchId })));
    await advance(5_000);
    vi.unstubAllGlobals();
    expect(report).toHaveBeenCalledTimes(1);
    expect(String(report.mock.calls[0]?.[0])).toMatch(/MATCH_DELETED/);
  });

  it('Back to scoring calls back() and never confirms', async () => {
    const w = await world();
    renderSummary(w);
    await playStory();
    fireEvent.click(screen.getByRole('button', { name: 'Back to scoring' }));
    expect(w.back).toHaveBeenCalledTimes(1);
    expect(w.confirm).not.toHaveBeenCalled();
  });

  it('an unrated match skips Elo', async () => {
    const w = await world({ rated: false });
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    expect(screen.queryByRole('group', { name: 'Rating change' })).toBeNull();
    expect(screen.getByText('Friendly match: not rated')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  });

  it('a saved match with no rating entry shows the final actions without Elo', async () => {
    // the match is saved and rated, but the answer names a match the history has no entry for
    const w = await world({
      confirm: async (real) => {
        must(await real());
        return { ok: true, value: { matchId: 'not-in-the-history' } };
      },
    });
    renderSummary(w);
    await playStory();
    fireEvent.click(confirmButton()!);
    await advance(5_000);
    expect(screen.queryByRole('group', { name: 'Rating change' })).toBeNull();
    expect(screen.getByText('The rating change will show in the league table')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  });
});

describe('MatchSummary: input identity', () => {
  it('a parent re-render with an equal input does not restart the story', async () => {
    const w = await world();
    const view = renderSummary(w);
    await advance(480);
    expect(shownChips()).toHaveLength(2);
    view.rerenderWith({ ...w.input, names: { ...w.input.names } });
    // a restarted story would show only the first game again 250 ms later
    await advance(250);
    expect(shownChips()).toHaveLength(2);
  });

  it('another held decision (a different final) restarts the story from its first frame', async () => {
    const w = await world();
    const view = renderSummary(w);
    await playStory();
    expect(confirmButton()).toBeInTheDocument();
    const retired = overState(BO3, [
      ...points('A', 11),
      ...points('A', 3),
      { type: 'match.abandoned', reason: 'retired', winner: 'B' },
    ]);
    view.rerenderWith({ ...w.input, final: retired });
    await advance(0);
    expect(confirmButton()).toBeNull(); // the story plays again before the decision
    await playStory();
    expect(confirmButton()).toBeInTheDocument();
    expect(screen.getByText('Ann retired')).toBeInTheDocument(); // Bob won: Ann retired
  });
});

describe('MatchSummary: reduced motion', () => {
  it('shows each phase at its final frame and starts no animation', async () => {
    reducedMotion.value = true;
    const w = await world();
    renderSummary(w);
    await advance(0);
    expect(shownChips()).toHaveLength(2);
    expect(score()).toBe('2 : 0');
    expect(confirmButton()).toHaveFocus();
    fireEvent.click(confirmButton()!);
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    await advance(5_000);
    const elo = screen.getByRole('group', { name: 'Rating change' });
    expect(elo).toHaveTextContent('→');
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
    expect(animateSpy).not.toHaveBeenCalled();
  });
});

describe('MatchSummary: positions', () => {
  it('reads the score in table order and marks the winner on the right', async () => {
    reducedMotion.value = true;
    const w = await world({ leftSide: 'B' });
    renderSummary(w);
    await advance(0);
    expect(score()).toBe('0 : 2');
    const names = screen.getAllByTestId(/-name$/);
    expect(names.map((n) => n.textContent)).toEqual(['Bob', 'Ann']);
    expect(screen.getByTestId('winner-name')).toHaveTextContent('Ann');
    expect(screen.getByTestId('winner-underline').className).toContain('origin-right');
  });
});
