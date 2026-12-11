import { useCallback, useEffect, useRef, useState } from 'react';

/** A throw of the session for one match. */
interface Fatal {
  readonly matchId: string;
  readonly thrown: unknown;
}

/**
 * A session's throws, keyed by match like its `shown` state: the current match's throws during render to the
 * nearest error boundary. One from another match's session (a call still in flight after the screen moved on) does
 * not end this match's screen: it is moved aside and reported once (no screen shows that match any more), so a
 * later match never reports it again and a screen back on that match does not throw it. A throw after the screen
 * unmounted (no render left to throw from) is reported at once.
 */
export function useFatal(matchId: string): (fatal: Fatal) => void {
  const [held, setHeld] = useState<{ fatal: Fatal | null; stale: Fatal | null }>({
    fatal: null,
    stale: null,
  });
  let { fatal, stale } = held;
  if (fatal !== null && fatal.matchId !== matchId) {
    // Adjusted during render (React re-renders at once): the effect below reports it.
    stale = fatal;
    fatal = null;
    setHeld({ fatal, stale });
  }
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (stale !== null) reportError(stale.thrown);
  }, [stale]);
  const report = useCallback((next: Fatal) => {
    if (mounted.current) setHeld((h) => ({ ...h, fatal: next }));
    else reportError(next.thrown);
  }, []);
  if (fatal !== null) throw fatal.thrown;
  return report;
}
