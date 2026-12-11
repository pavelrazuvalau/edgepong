import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A throw of the session for one match. */
interface Fatal {
  readonly matchId: string;
  readonly thrown: unknown;
}

/**
 * A session's throws, keyed by match like its `shown` state: the first throw of the match on screen goes during
 * render to the nearest error boundary. Every other throw is reported once, at once: a second one while the first
 * waits for its render (two in the same tick never overwrite each other; the boundary shows only one), one from
 * another match's session (a call still in flight after the screen moved on: it does not end this match's screen,
 * and a screen back on that match does not throw it), and one after the screen unmounted (no render left to throw
 * from). A throw held for a match the screen leaves before it renders is moved aside and reported once too.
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
  /** The match on screen, set in the commit, so a throw settling after it sees the new match. */
  const onScreen = useRef(matchId);
  /** Whether a throw is held for render; only the first one is. */
  const holding = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    onScreen.current = matchId;
  }, [matchId]);
  useEffect(() => {
    if (stale === null) return;
    reportError(stale.thrown);
    holding.current = false;
  }, [stale]);
  const report = useCallback((next: Fatal) => {
    if (!mounted.current || holding.current || next.matchId !== onScreen.current) {
      reportError(next.thrown);
      return;
    }
    holding.current = true;
    setHeld((h) => ({ ...h, fatal: next }));
  }, []);
  if (fatal !== null) throw fatal.thrown;
  return report;
}
