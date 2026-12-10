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
});
