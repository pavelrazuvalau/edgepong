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
import { SavingBall } from './saving-ball';

afterEach(resetMotionSpy);

describe('SavingBall', () => {
  it('is a status with the label', () => {
    render(<SavingBall label="Saving…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
  });

  it('bounces in a loop and stops on unmount', () => {
    const { unmount } = render(<SavingBall label="Saving…" />);
    const calls = animateSpy.mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(calls[0]?.[2]).toMatchObject({ repeat: Infinity });
    expect(() => unmount()).not.toThrow();
  });

  it('shows a static ball and starts no animation under reduced motion', () => {
    reducedMotion.value = true;
    render(<SavingBall label="Saving…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    expect(screen.getByTestId('saving-ball')).toBeInTheDocument();
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('pops the ball away (quick) when the save is done', () => {
    const { rerender } = render(<SavingBall label="Saving…" />);
    animateSpy.mockClear();
    rerender(<SavingBall label="Saving…" done />);
    const pop = animateSpy.mock.calls.find(([el]) => el === screen.getByTestId('saving-ball'));
    expect(pop?.[1]).toMatchObject({ scale: [1, 1.5, 0], opacity: [1, 1, 0] });
    expect(pop?.[2]).toMatchObject({ duration: 0.25 });
  });

  it('starts no pop under reduced motion', () => {
    reducedMotion.value = true;
    const { rerender } = render(<SavingBall label="Saving…" />);
    rerender(<SavingBall label="Saving…" done />);
    expect(animateSpy).not.toHaveBeenCalled();
  });
});
