import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { createContext, useContext, type ReactNode } from 'react';

const MotionPresent = createContext(false);

/** True under a MotionProvider; `m` components throw without one, so callers fall back to no animation. */
export function useMotionAvailable(): boolean {
  return useContext(MotionPresent);
}

/** Motion's features load once, `m` components only; `reducedMotion="user"` follows the OS setting. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <MotionPresent.Provider value>{children}</MotionPresent.Provider>
      </MotionConfig>
    </LazyMotion>
  );
}
