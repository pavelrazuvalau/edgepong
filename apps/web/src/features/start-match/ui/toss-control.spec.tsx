import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
/** The choice buttons of the player who chooses now ("<name> won the toss and chooses" / "<name> chooses"). */
const choice = (name: string) =>
  screen.getByRole('group', { name: new RegExp(`^${name} (won the toss and )?chooses$`) });
const pick = (group: HTMLElement, label: 'Serve' | 'Receive' | 'End') =>
  fireEvent.click(within(group).getByRole('button', { name: label }));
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

  it('Random toss lands on the drawn end after exactly that many bounces: that player won the lot', async () => {
    const expected = drawToss(seededRandom(1));
    setup(1);
    toss();
    const ball = screen.getByTestId('toss-ball');
    expect(ball).toHaveAttribute('data-bounces', String(expected.bounces));
    expect(start()).toBeDisabled();
    await advance(5000);
    expect(screen.queryByTestId('toss-ball')).toBeNull();
    expect(flights(ball)).toBe(expected.bounces);
    expect(ball).toHaveAttribute('data-flights', String(expected.bounces));
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'done');
    // Anna stands at the left end: the drawn end's player wins the lot; nobody serves before the choice
    const winner = expected.lotEnd === 'left' ? 'Anna' : 'Igor';
    expect(screen.getByRole('status')).toHaveTextContent(`${winner} won the toss`);
    expect(half(winner)).toHaveTextContent('Won the toss');
    expect(choice(winner)).toBeInTheDocument();
    expect(screen.queryByTestId('serve-ball')).toBeNull();
    expect(start()).toBeDisabled();
  });

  it('the winner chooses to serve; the opponent chooses the end (Swap sides); Start sends both', async () => {
    const onStart = setup(1); // seed 1: Igor wins the lot
    toss();
    await advance(5000);
    pick(choice('Igor'), 'Serve');
    expect(screen.getByText('Anna chooses the end: swap sides if needed.')).toBeInTheDocument();
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', 'right');
    expect(screen.getByRole('status')).toHaveTextContent('Igor serves first');
    swap();
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: 'B', leftSide: 'B' });
  });

  it('the winner chooses to receive: the opponent serves', async () => {
    const onStart = setup(1);
    toss();
    await advance(5000);
    pick(choice('Igor'), 'Receive');
    expect(screen.getByText('Anna chooses the end: swap sides if needed.')).toBeInTheDocument();
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: 'A', leftSide: 'A' });
  });

  it('the winner chooses the end; Start waits until the opponent chooses to serve or to receive', async () => {
    const onStart = setup(1);
    toss();
    await advance(5000);
    pick(choice('Igor'), 'End');
    expect(screen.getByText('Igor chooses the end: swap sides if needed.')).toBeInTheDocument();
    expect(start()).toBeDisabled();
    swap(); // Igor takes the left end
    pick(choice('Anna'), 'Receive');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: 'B', leftSide: 'B' });
    pick(choice('Anna'), 'Serve');
    fireEvent.click(start());
    expect(onStart).toHaveBeenLastCalledWith({ firstServer: 'A', leftSide: 'B' });
  });

  it('the lot is won by the player standing at the drawn end after a swap', async () => {
    const expected = drawToss(seededRandom(7));
    const onStart = setup(7);
    swap();
    toss();
    await advance(5000);
    // Igor stands on the left after the swap.
    const winner = expected.lotEnd === 'left' ? 'Igor' : 'Anna';
    pick(choice(winner), 'Serve');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({
      firstServer: winner === 'Igor' ? 'B' : 'A',
      leftSide: 'B',
    });
  });

  it('a tap on a half after the lot overrides it by hand', async () => {
    const onStart = setup(1);
    toss();
    await advance(5000);
    fireEvent.click(half('Anna'));
    expect(screen.queryByRole('group', { name: /won the toss/ })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Anna serves first');
    fireEvent.click(start());
    expect(onStart).toHaveBeenCalledWith({ firstServer: 'A', leftSide: 'A' });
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

  it('a tap during the toss jumps to the drawn lot, never to the tapped half', async () => {
    setup(1); // seed 1: the right end, Igor
    toss();
    await advance(100);
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'tossing');
    fireEvent.click(half('Anna'));
    await advance(20);
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'skipped');
    expect(choice('Igor')).toBeInTheDocument();
    expect(half('Anna')).toHaveAttribute('aria-pressed', 'false');
    expect(start()).toBeDisabled();
  });

  it('a flight that throws is reported and the toss lands on the drawn lot: Swap and the choices work', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    animateSpy.mockImplementationOnce(() => {
      throw new Error('bad keyframes');
    });
    setup(1); // seed 1: the right end, Igor
    toss();
    await advance(100);
    vi.unstubAllGlobals();
    expect(report).toHaveBeenCalledWith(new Error('bad keyframes'));
    expect(screen.getByTestId('toss')).toHaveAttribute('data-toss', 'skipped');
    expect(screen.queryByTestId('toss-ball')).toBeNull();
    pick(choice('Igor'), 'Serve');
    expect(start()).toBeEnabled();
    swap();
    expect(ends()[0]).toContain('Igor');
  });

  it('under reduced motion shows the lot at once and animates nothing', async () => {
    reducedMotion.value = true;
    setup(1);
    toss();
    await advance(20);
    expect(choice('Igor')).toBeInTheDocument();
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('a second toss draws the source’s next lot and drops the choices', async () => {
    const source = seededRandom(3);
    const first = drawToss(source);
    const second = drawToss(source);
    const winner = (end: 'left' | 'right') => (end === 'left' ? 'Anna' : 'Igor');
    setup(3);
    toss();
    await advance(5000);
    pick(choice(winner(first.lotEnd)), 'Serve');
    expect(start()).toBeEnabled();
    toss();
    expect(screen.getByTestId('toss-ball')).toHaveAttribute('data-bounces', String(second.bounces));
    await advance(5000);
    expect(choice(winner(second.lotEnd))).toBeInTheDocument();
    expect(start()).toBeDisabled();
  });
});
