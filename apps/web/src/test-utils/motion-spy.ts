import { vi } from 'vitest';

/**
 * Shared doubles for specs of animated components. Motion keeps its media query in a module-level singleton,
 * so the wrapper hook is stubbed and `animate` is wrapped (calls pass through) so a spec can prove that an
 * animation was, or was not, started. Use from a spec as:
 *   vi.mock('../motion/use-reduced-motion', async () => (await import('<here>')).reducedMotionModule);
 *   vi.mock('motion/react', async (orig) => (await import('<here>')).withAnimateSpy(await orig()));
 */
export const reducedMotion = { value: false };
export const animateSpy = vi.fn();

export const reducedMotionModule = { useReducedMotion: () => reducedMotion.value };

export function withAnimateSpy<T extends { animate: (...args: never[]) => unknown }>(actual: T): T {
  return {
    ...actual,
    animate: (...args: Parameters<T['animate']>) => {
      animateSpy(...args);
      return (actual.animate as (...a: unknown[]) => unknown)(...args);
    },
  };
}

export function resetMotionSpy(): void {
  animateSpy.mockClear();
  reducedMotion.value = false;
}
