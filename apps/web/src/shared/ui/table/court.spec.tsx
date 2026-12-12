import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { animateSpy, reducedMotion, resetMotionSpy } from '../../../test-utils/motion-spy';

vi.mock(
  '../motion/use-reduced-motion',
  async () => (await import('../../../test-utils/motion-spy')).reducedMotionModule,
);
vi.mock('motion/react', async (importOriginal) =>
  (await import('../../../test-utils/motion-spy')).withAnimateSpy(
    await importOriginal<typeof import('motion/react')>(),
  ),
);

import '../../i18n';
import { Court, type CourtProps } from './court';

afterEach(resetMotionSpy);

const base: CourtProps = {
  left: { name: 'Anna', points: 10, gamesWon: 1 },
  right: { name: 'Boris', points: 10, gamesWon: 0 },
  server: 'left',
  swapKey: 0,
};

describe('Court', () => {
  it('has one button per half, named with the player, left first', () => {
    render(<Court {...base} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName('Point to Anna');
    expect(buttons[1]).toHaveAccessibleName('Point to Boris');
  });

  it('draws the focus ring inside the half (the court clips an outside ring)', () => {
    render(<Court {...base} />);
    const cls = screen.getAllByRole('button')[0]?.className ?? '';
    expect(cls).toContain('focus-visible:-outline-offset-4');
    expect(cls).not.toContain('focus-visible:outline-offset-2');
  });

  it('reports the tapped side', () => {
    const onPoint = vi.fn();
    render(<Court {...base} onPoint={onPoint} />);
    fireEvent.click(screen.getByRole('button', { name: 'Point to Anna' }));
    fireEvent.click(screen.getByRole('button', { name: 'Point to Boris' }));
    expect(onPoint.mock.calls).toEqual([['left'], ['right']]);
  });

  const STEP_S = 'min(24cqi,10cqb)';
  const STEP_M = 'min(19cqi,9cqb)';
  const STEP_L = 'min(14.5cqi,8cqb)';

  it.each([
    ['Alexandrovich-Konstantinopolsky Ivan Petrovic', 'Alexandrovi…'],
    ['Константинопольский-Преображенский', 'Константино…'],
    ['Abcdefghijkl', 'Abcdefghijkl'], // exactly 12: whole
    ['Anna Marie Smith', 'Anna Marie…'], // the space before "…" is trimmed
    ['Abcdefghije\u0308xyz', 'Abcdefghije\u0308…'], // a combined grapheme is not split
  ])('shows %j as %j on one line, the full name in title and in the button name', (full, shown) => {
    render(<Court {...base} left={{ name: full, points: 0, gamesWon: 0 }} />);
    const label = screen.getByTitle(full);
    expect(label.textContent).toBe(shown);
    expect(label.className).toContain('truncate');
    expect(label.className).toContain('font-display');
    expect(screen.getByRole('button', { name: `Point to ${full}` })).toBeInTheDocument();
  });

  it.each([
    ['Anna', 'Boris', STEP_S],
    ['Anna', 'Alexandra', STEP_M], // 9
    ['Anna', 'Konstantin', STEP_L], // 10
    ['Anna', 'Alexandrovich-Konstantinopolsky', STEP_L], // shown as 12
  ])('%s vs %s: both halves share the size step of the longer name', (a, b, step) => {
    render(
      <Court
        {...base}
        left={{ name: a, points: 0, gamesWon: 0 }}
        right={{ name: b, points: 0, gamesWon: 0 }}
      />,
    );
    expect(screen.getByTitle(a).className).toContain(step);
    expect(screen.getByTitle(b).className).toContain(step);
  });

  it('shows two-digit scores in fixed slots (23 : 21)', () => {
    render(
      <Court
        {...base}
        left={{ name: 'Anna', points: 23, gamesWon: 0 }}
        right={{ name: 'Boris', points: 21, gamesWon: 0 }}
      />,
    );
    expect(screen.getByText('23').className).toContain('min-w-[2ch]');
    expect(screen.getByText('21').className).toContain('min-w-[2ch]');
  });

  it('describes score, games and serve to assistive technology', () => {
    render(<Court {...base} />);
    expect(screen.getByRole('button', { name: 'Point to Anna' })).toHaveAccessibleDescription(
      'Score 10, 1 game won Serving',
    );
    expect(screen.getByRole('button', { name: 'Point to Boris' })).toHaveAccessibleDescription(
      'Score 10, 0 games won',
    );
  });

  it('sizes the score by its half unless told otherwise', () => {
    render(<Court {...base} />);
    expect(screen.getAllByText('10')[0]?.className).toContain('min(88cqi,40cqb)');
  });

  it('shows the games on the net, left number for the left half, hidden from assistive technology', () => {
    render(<Court {...base} />); // Anna 1 game on the left, Boris 0 on the right
    const left = screen.getByTestId('games-left');
    const right = screen.getByTestId('games-right');
    expect([left.textContent, right.textContent]).toEqual(['1', '0']);
    for (const box of [left, right]) {
      expect(box).toHaveAttribute('aria-hidden', 'true');
      expect(box.className).toContain('pointer-events-none');
    }
    expect(left.className).toContain('right-1/2');
    expect(right.className).toContain('left-1/2');
    expect(screen.queryByText(/Games \d/)).toBeNull();
  });

  it('the games chip follows the halves after a change of ends', () => {
    const { rerender } = render(<Court {...base} />);
    rerender(<Court {...base} left={base.right} right={base.left} swapKey={1} />);
    expect([
      screen.getByTestId('games-left').textContent,
      screen.getByTestId('games-right').textContent,
    ]).toEqual(['0', '1']);
  });

  it('draws no games chip when showGames is false', () => {
    render(<Court {...base} showGames={false} />);
    expect(screen.queryByTestId('games-left')).toBeNull();
    expect(screen.queryByTestId('games-right')).toBeNull();
  });

  it('paints the net over the games chip, so the net is its divider', () => {
    render(<Court {...base} />);
    const net = screen.getByTestId('net');
    const order = screen.getByTestId('games-right').compareDocumentPosition(net);
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('draws marks as cards in one row that never wraps, named for assistive technology', () => {
    render(<Court {...base} left={{ ...base.left, marks: ['yellow', 'yellow-red', 'timeout'] }} />);
    const half = screen.getByRole('button', { name: 'Point to Anna' });
    const marks = half.querySelectorAll('[role="img"]');
    expect([...marks].map((m) => m.getAttribute('aria-label'))).toEqual([
      'Yellow card',
      'Yellow-red card',
      'Timeout',
    ]);
    const row = marks[0]?.parentElement;
    expect(row?.className).toContain('flex-nowrap');
    expect(row?.className).not.toContain('flex-wrap ');
  });

  it('draws no serve ball without a server', () => {
    render(<Court {...base} server={null} />);
    expect(screen.queryByTestId('serve-ball')).not.toBeInTheDocument();
  });

  it('the serve ball follows the server', () => {
    const { rerender } = render(<Court {...base} />);
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', 'left');
    rerender(<Court {...base} server="right" />);
    expect(screen.getByTestId('serve-ball')).toHaveAttribute('data-side', 'right');
    expect(screen.getByRole('button', { name: 'Point to Boris' })).toHaveAccessibleDescription(
      'Score 10, 0 games won Serving',
    );
  });

  it('swaps on swapKey without remounting the buttons or losing focus', () => {
    const { rerender } = render(<Court {...base} />);
    const [leftBtn, rightBtn] = screen.getAllByRole('button');
    leftBtn?.focus();
    animateSpy.mockClear();
    rerender(<Court {...base} left={base.right} right={base.left} server="right" swapKey={1} />);
    const after = screen.getAllByRole('button');
    expect(after[0]).toBe(leftBtn);
    expect(after[1]).toBe(rightBtn);
    expect(document.activeElement).toBe(leftBtn);
    expect(after[0]).toHaveAccessibleName('Point to Boris');
    // both halves and the ball slide, with the move duration and ease-in-out
    const slides = animateSpy.mock.calls.filter((c) => c[0] === after[0] || c[0] === after[1]);
    expect(slides).toHaveLength(2);
    for (const call of slides) {
      expect(call[2]).toMatchObject({ duration: 0.4, ease: [0.65, 0, 0.35, 1] });
    }
  });

  it('does not swap-animate when swapKey is unchanged', () => {
    const { rerender } = render(<Court {...base} />);
    rerender(<Court {...base} left={{ ...base.left, points: 11 }} />);
    expect(animateSpy).toHaveBeenCalledTimes(1); // only the digit pop
    expect(animateSpy.mock.calls[0]?.[2]).toMatchObject({ duration: 0.25 });
  });

  it('starts no animation under reduced motion: not the swap, not the ball, not the digit', () => {
    reducedMotion.value = true;
    const elementAnimate = vi.fn();
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: elementAnimate,
    });
    try {
      const { rerender } = render(<Court {...base} />);
      rerender(
        <Court
          {...base}
          left={{ ...base.right, points: 11 }}
          right={base.left}
          server="right"
          swapKey={1}
        />,
      );
      expect(screen.getAllByRole('button')[0]).toHaveAccessibleName('Point to Boris');
      expect(animateSpy).not.toHaveBeenCalled();
      expect(elementAnimate).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'animate');
    }
  });
});
