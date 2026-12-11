import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMotionSpy } from '../../../test-utils/motion-spy';

vi.mock(
  '../../../shared/ui/motion/use-reduced-motion',
  async () => (await import('../../../test-utils/motion-spy')).reducedMotionModule,
);
vi.mock('motion/react', async (importOriginal) =>
  (await import('../../../test-utils/motion-spy')).withAnimateSpy(
    await importOriginal<typeof import('motion/react')>(),
  ),
);

import { renderSummary, summaryWorld } from '../../../test-utils/summary-world';
import { ELO_DURATION_MS, SAVE_TO_ELO_MS, storyDurationMs } from '../index';

// The catalog e2e drives the page clock for exactly these lengths (no real-time waits, 06 §5), so they must be the
// summary's real lengths: nothing 1 ms before, everything at the length.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  resetMotionSpy();
});

/** Moves the fake clock in small steps, each in its own act(), so effects scheduled on the way run in time. */
async function advance(ms: number) {
  const STEP = 10;
  for (let t = 0; t < ms; t += STEP) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(STEP, ms - t)));
  }
}
const confirmButton = () => screen.queryByRole('button', { name: 'Confirm result' });
const playAgain = () => screen.queryByRole('button', { name: 'Play again' });
const elo = () => screen.queryByRole('group', { name: 'Rating change' });

describe('MatchSummary lengths', () => {
  it('the story with a winner ends on the decision exactly after storyDurationMs', async () => {
    renderSummary(await summaryWorld(createInMemoryStore()));
    const total = storyDurationMs({ games: 2, winner: true });
    await advance(total - 1);
    expect(confirmButton()).toBeNull();
    await advance(1);
    expect(confirmButton()).toBeInTheDocument();
  });

  it('a story without a winner has only the game beats', () => {
    expect(storyDurationMs({ games: 3, winner: false })).toBe(250 + 230 + 230);
    expect(storyDurationMs({ games: 3, winner: true })).toBeGreaterThan(250 + 230 + 230);
  });

  it('the Elo block slides in exactly SAVE_TO_ELO_MS after Confirm', async () => {
    renderSummary(await summaryWorld(createInMemoryStore()));
    await advance(storyDurationMs({ games: 2, winner: true }));
    fireEvent.click(confirmButton()!);
    await advance(SAVE_TO_ELO_MS - 1);
    expect(elo()).toBeNull();
    await advance(1);
    expect(elo()).toBeInTheDocument();
  });

  it('the Elo beat ends on the final actions exactly ELO_DURATION_MS after the block shows', async () => {
    renderSummary(await summaryWorld(createInMemoryStore()));
    await advance(storyDurationMs({ games: 2, winner: true }));
    fireEvent.click(confirmButton()!);
    await advance(SAVE_TO_ELO_MS);
    await advance(ELO_DURATION_MS - 1);
    expect(playAgain()).toBeNull();
    await advance(1);
    expect(playAgain()).toBeInTheDocument();
  });
});
