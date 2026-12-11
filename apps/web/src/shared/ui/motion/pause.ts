import type { Beat } from './sequence';

/** What a beat gets from `createSequence`. */
export type BeatCtx = Parameters<Beat['run']>[0];

/**
 * Waits `ms`, or not at all when the beat runs instantly or is aborted (a skip). It always resolves, never rejects:
 * an aborted beat goes on to its final frame (the `Beat` contract), so `run()` is not rejected by a skip.
 */
export function pause(ms: number, { instant, signal }: BeatCtx): Promise<void> {
  if (instant || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}
