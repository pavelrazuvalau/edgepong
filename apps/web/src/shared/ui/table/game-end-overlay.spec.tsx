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
import { GameEndOverlay } from './game-end-overlay';

afterEach(resetMotionSpy);

const props = {
  title: 'Game to Anna',
  detail: '11 : 8 · games 1 : 0',
  actionLabel: 'Next game',
};

describe('GameEndOverlay', () => {
  it('shows title, detail and the action, and is not a modal dialog', () => {
    render(<GameEndOverlay {...props} onAction={() => undefined} />);
    expect(screen.getByText('Game to Anna')).toBeInTheDocument();
    expect(screen.getByText('11 : 8 · games 1 : 0')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Game to Anna' })).toBeInTheDocument();
  });

  it('focuses the action when shown and calls it on activation', () => {
    const onAction = vi.fn();
    render(<GameEndOverlay {...props} onAction={onAction} />);
    const action = screen.getByRole('button', { name: 'Next game' });
    expect(document.activeElement).toBe(action);
    fireEvent.click(action);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('fades in, except under reduced motion', () => {
    render(<GameEndOverlay {...props} onAction={() => undefined} />);
    expect(animateSpy).toHaveBeenCalledTimes(1);
    expect(animateSpy.mock.calls[0]?.[2]).toMatchObject({ duration: 0.25 });
  });

  it('starts no animation under reduced motion', () => {
    reducedMotion.value = true;
    render(<GameEndOverlay {...props} onAction={() => undefined} />);
    expect(animateSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Next game' })).toBeVisible();
  });
});
