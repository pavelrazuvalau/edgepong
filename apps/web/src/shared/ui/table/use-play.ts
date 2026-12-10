import { animate, type AnimationPlaybackControls } from 'motion/react';
import { useCallback } from 'react';
import { MOTION, useReducedMotion } from '../motion';

type Play = (
  element: Element | null,
  ...args: Parameters<typeof animate> extends [unknown, ...infer Rest] ? Rest : never
) => AnimationPlaybackControls | undefined;

/**
 * The one place the table primitives start an animation. Under reduced motion it starts nothing (the element
 * simply stays in its final state), so a spec observes "no movement" as "`animate` was never called".
 * Motion's `animate` writes through the CSSOM / Web Animations only, which the CSP allows.
 */
export function usePlay(): Play {
  const reduced = useReducedMotion();
  return useCallback<Play>(
    (element, ...args) => (reduced || !element ? undefined : animate(element, ...args)),
    [reduced],
  );
}

/** MOTION.easeInOut as the mutable cubic-bezier tuple Motion's types ask for. */
export const EASE_IN_OUT: [number, number, number, number] = [...MOTION.easeInOut];
