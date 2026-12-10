import { render, screen } from '@testing-library/react';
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
import { ServeBall } from './serve-ball';

afterEach(resetMotionSpy);

describe('ServeBall', () => {
  it('is announced as the serve marker and sits on its side', () => {
    render(<ServeBall side="right" />);
    const ball = screen.getByRole('img', { name: 'Serving' });
    expect(ball).toHaveAttribute('data-side', 'right');
  });

  it('slides with the move duration and ease-in-out when the side changes', () => {
    const { rerender } = render(<ServeBall side="left" />);
    expect(animateSpy).not.toHaveBeenCalled();
    rerender(<ServeBall side="right" />);
    expect(screen.getByRole('img', { name: 'Serving' })).toHaveAttribute('data-side', 'right');
    expect(animateSpy).toHaveBeenCalledTimes(1);
    expect(animateSpy.mock.calls[0]?.[2]).toMatchObject({
      duration: 0.4,
      ease: [0.65, 0, 0.35, 1],
    });
  });

  it('does not move under reduced motion', () => {
    reducedMotion.value = true;
    const { rerender } = render(<ServeBall side="left" />);
    rerender(<ServeBall side="right" />);
    expect(screen.getByRole('img', { name: 'Serving' })).toHaveAttribute('data-side', 'right');
    expect(animateSpy).not.toHaveBeenCalled();
  });
});
