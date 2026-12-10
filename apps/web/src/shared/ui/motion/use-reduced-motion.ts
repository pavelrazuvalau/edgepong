import { useReducedMotion as useMotionReducedMotion } from 'motion/react';

/** True when the person asked for reduced motion; a wrapper so tests stub one place. */
export function useReducedMotion(): boolean {
  return useMotionReducedMotion() ?? false;
}
