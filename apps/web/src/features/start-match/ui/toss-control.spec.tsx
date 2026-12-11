import { act, fireEvent, render, screen } from '@testing-library/react';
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

import { drawToss } from '../../../entities/match';
import { seededRandom } from '../../../shared/lib/random';
import '../../../shared/i18n';
import { TossControl } from './toss-control';

const NAMES = { A: 'Anna', B: 'Igor' };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  resetMotionSpy();
});

/** Steps fake time in small acts so each bounce's effects and promises settle between steps. */
async function advance(ms: number) {
  for (let t = 0; t < ms; t += 10) {
    await act(() => vi.advanceTimersByTimeAsync(10));
  }
}

function setup(seed = 1) {
  const onStart = vi.fn();
  render(<TossControl names={NAMES} random={seededRandom(seed)} onStart={onStart} />);
  return onStart;
}
const half = (name: string) => screen.getByRole('button', { name: `${name} serves first` });
const start = () => screen.getByRole('button', { name: 'Start match' });
const toss = () => fireEvent.click(screen.getByRole('button', { name: 'Random toss' }));
const swap = () => fireEvent.click(screen.getByRole('button', { name: 'Swap sides' }));
/** The names in table order, left end first. */
const ends = () =>
  screen.getAllByRole('button', { name: /serves first/ }).map((b) => b.textContent ?? '');
/** The animate calls that moved the toss ball (one per flight over the net). */
const flights = (ball: Element) => animateSpy.mock.calls.filter(([el]) => el === ball).length;

describe('TossControl', () => {
  it('cannot start before the serve is given', () => {
    setup();
    expect(start()).toBeDisabled();
    expect(half('Anna')).toHaveAttribute('aria-pressed', 'false');
  });

  it('a tap on a half gives that player the serve', () => {
    const onStart = setup();
    fireEvent.click(half('Igor'));
    expect(half('Igor')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', 'right');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: 'B', leftSide: 'A' });
  });

  it('Swap sides flips leftSide and keeps the server', () => {
    const onStart = setup();
    expect(ends()[0]).toMatch(/^Anna/);
    fireEvent.click(half('Anna'));
    swap();
    expect(ends()[0]).toMatch(/^Igor/);
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', 'right');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: 'A', leftSide: 'B' });
    swap();
    fireEvent.click(start());
    expect(onStart).toHaveBeenLastCalledWith({ firstServer: 'A', leftSide: 'A' });
  });

  it('Random toss serves the side drawToss returns after exactly that many bounces', async () => {
    const expected = drawToss(seededRandom(1));
    const onStart = setup(1);
    toss();
    const ball = screen.getByTestId('toss-ball');
    expect(ball).toHaveAttribute('data-bounces', String(expected.bounces));
    expect(start()).toBeDisabled();
    await advance(5000);
    expect(screen.queryByTestId('toss-ball')).toBeNull();
    expect(flights(ball)).toBe(expected.bounces);
    expect(ball).toHaveAttribute('data-flights', String(expected.bounces));
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', expected.serving);
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'done');
    const server = expected.serving === 'left' ? 'A' : 'B';
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: server, leftSide: 'A' });
  });

  it('maps the drawn end to the player standing there after a swap', async () => {
    const expected = drawToss(seededRandom(7));
    const onStart = setup(7);
    swap();
    toss();
    await advance(5000);
    fireEvent.click(start());
    // Igor stands on the left after the swap.
    const server = expected.serving === 'left' ? 'B' : 'A';
    expect(onStart).toHaveBeenCalledWith({ firstServer: server, leftSide: 'B' });
  });

  it('each flight hops over the net within one scene beat', async () => {
    const expected = drawToss(seededRandom(1));
    setup(1);
    toss();
    const ball = screen.getByTestId('toss-ball');
    await advance(5000);
    const calls = animateSpy.mock.calls.filter(([el]) => el === ball);
    expect(calls).toHaveLength(expected.bounces);
    for (const [, keyframes, options] of calls) {
      // the court is seen from above: the ball hops toward the viewer over the net and lands back at its size
      const { scale } = keyframes as { scale: number[] };
      expect(scale[0]).toBe(1);
      expect(scale[1]).toBeGreaterThan(1);
      expect(scale.at(-1)).toBe(1);
      expect((options as { duration: number }).duration).toBeLessThanOrEqual(0.9);
    }
  });

  it('a tap during the toss jumps to the result', async () => {
    const expected = drawToss(seededRandom(1));
    setup(1);
    toss();
    await advance(100);
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'tossing');
    fireEvent.click(half('Anna'));
    await advance(20);
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'skipped');
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', expected.serving);
    expect(start()).toBeEnabled();
  });

  it('under reduced motion shows the result at once and animates nothing', async () => {
    reducedMotion.value = true;
    const expected = drawToss(seededRandom(1));
    setup(1);
    toss();
    await advance(20);
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', expected.serving);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('two tosses draw from the same source in turn', async () => {
    const source = seededRandom(3);
    const first = drawToss(source);
    const second = drawToss(source);
    setup(3);
    toss();
    await advance(5000);
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', first.serving);
    toss();
    expect(screen.getByTestId('toss-ball')).toHaveAttribute('data-bounces', String(second.bounces));
    await advance(5000);
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', second.serving);
  });
});
