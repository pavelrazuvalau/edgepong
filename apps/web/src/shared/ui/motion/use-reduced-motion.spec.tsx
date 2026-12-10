import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider } from './motion-provider';
import { useReducedMotion } from './use-reduced-motion';

// Motion keeps the media query in a module-level singleton, so the library hook is stubbed here;
// the wrapper's own contract is "always a boolean".
const motionHook = vi.hoisted(() => vi.fn<() => boolean | null>());
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: motionHook,
}));

function Probe() {
  return <p>{useReducedMotion() ? 'reduced' : 'full'}</p>;
}

describe('useReducedMotion', () => {
  beforeEach(() => {
    motionHook.mockReset();
  });

  it('reports reduced motion when Motion does', () => {
    motionHook.mockReturnValue(true);
    render(<Probe />);
    expect(screen.getByText('reduced')).toBeInTheDocument();
  });

  it('treats an unknown preference (null) as full motion', () => {
    motionHook.mockReturnValue(null);
    render(<Probe />);
    expect(screen.getByText('full')).toBeInTheDocument();
  });

  it('MotionProvider renders its children', () => {
    motionHook.mockReturnValue(false);
    render(
      <MotionProvider>
        <Probe />
      </MotionProvider>,
    );
    expect(screen.getByText('full')).toBeInTheDocument();
  });
});
