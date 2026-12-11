import type { AppCoreError } from '@edgepong/app-core';
import type { MatchView } from '@edgepong/contracts';
import { useEffect, useMemo, useState } from 'react';
import { useCore } from '../../../shared/api/core';
import { openingLog } from './opening-log';
import { sessionActions, type SessionRefs } from './session-actions';
import type { PendingDecision, ScorerSession } from './session-types';

/** What the session shows, for the match it was loaded for. */
interface Shown {
  readonly matchId: string;
  readonly view: MatchView | null;
  readonly pending: PendingDecision | null;
  readonly error: AppCoreError | null;
  readonly letCalled: boolean;
}

const newRefs = (): SessionRefs => ({
  log: null,
  view: null,
  held: null,
  ended: false,
  queue: Promise.resolve(),
});

const nothingFor = (matchId: string): Shown => ({
  matchId,
  view: null,
  pending: null,
  error: null,
  letCalled: false,
});

/**
 * A session's throws, keyed by match like `shown`: the current match's throws during render to the nearest error
 * boundary; one from the previous match's session (a call still in flight) does not end this match's screen and is
 * reported instead (no screen shows that match any more).
 */
function useFatal(matchId: string) {
  const [fatal, setFatal] = useState<{ readonly matchId: string; readonly thrown: unknown } | null>(
    null,
  );
  useEffect(() => {
    if (fatal !== null && fatal.matchId !== matchId) reportError(fatal.thrown);
  }, [fatal, matchId]);
  if (fatal !== null && fatal.matchId === matchId) throw fatal.thrown;
  return setFatal;
}

/**
 * One scorer's session over a live match (spec §7.1–§7.3, §13): points, undo, referee events and the edit form
 * append through the core, one at a time in call order; the event that would end the match (`wouldFinish`, the
 * domain's fold) is held in `pending` and not sent, so the store keeps the match live at match point until
 * `confirm()` sends it with the MT-7 confirmation; `backToScoring()` drops it, and the next undo removes the last
 * stored event. Should the core still ask for a confirmation the session did not foresee
 * (`CONFIRMATION_REQUIRED`), the event is held the same way when the session's own fold ends the match with it;
 * otherwise the two folds disagree (a bug): it is reported and shown as a refusal, nothing stored. While a decision
 * is held, point, undo, referee and edit do nothing.
 *
 * The core has no query for a live match's events, so the session folds the log it keeps itself: the start
 * (read back from the match's opening state) plus every event it appended. It therefore opens only a match still
 * at its start, as the new-match flow does (it starts the match, then scores it); any other live match throws to
 * the nearest error boundary. A core query for a live match's events (planned with the local client, LM-1) would
 * let a scorer resume.
 * Events stored before the first point (a let, `server.corrected`, `sides.swapped`) are folded into that opening
 * state, so a remounted session cannot see them either (see `openingLog`).
 * A throw from the core (a `StorageError`: the device's storage failed) during point, undo or referee goes to the
 * error boundary too (a throw from the previous match's call is reported instead); `applyEdit()` and `confirm()`
 * reject with it, and their caller (the edit form, the summary) reports and shows it.
 */
export function useScorerSession(matchId: string): ScorerSession {
  const { core, ctx, ids } = useCore();
  const [shown, setShown] = useState<Shown>(() => nothingFor(matchId));
  const setFatal = useFatal(matchId);

  // The session's refs live in state, one set per match: a memo could be dropped and would lose the log.
  const [box, setBox] = useState(() => ({ matchId, refs: newRefs() }));
  let refs = box.refs;
  if (box.matchId !== matchId) {
    // Another match: a new session (React re-renders at once with the new state).
    const next = { matchId, refs: newRefs() };
    setBox(next);
    refs = next.refs;
  }

  const actions = useMemo(() => {
    // Updates from a session of another match (a call still in flight after matchId changed) are dropped.
    const update = (change: Partial<Omit<Shown, 'matchId'>>) =>
      setShown((s) => (s.matchId === matchId ? { ...s, ...change } : s));
    const show = {
      view: (view: MatchView) => update({ view }),
      pending: (pending: PendingDecision | null) => update({ pending }),
      error: (error: AppCoreError | null) => update({ error }),
      letCalled: (letCalled: boolean) => update({ letCalled }),
      fatal: (thrown: unknown) => setFatal({ matchId, thrown }),
    };
    return sessionActions({ core, ctx, ids, matchId, refs, show });
  }, [core, ctx, ids, matchId, refs, setFatal]);

  useEffect(() => {
    let active = true;
    core.matches
      .get(ctx, { matchId })
      .then((r) => {
        if (!active) return;
        if (!r.ok) {
          setShown({ ...nothingFor(matchId), error: r.error });
          return;
        }
        refs.log = openingLog(r.value);
        refs.view = r.value;
        setShown({ ...nothingFor(matchId), view: r.value });
      })
      .catch((thrown: unknown) => {
        if (active) setFatal({ matchId, thrown });
      });
    return () => {
      active = false;
    };
  }, [core, ctx, matchId, refs, setFatal]);

  const { view, pending, error, letCalled } =
    shown.matchId === matchId ? shown : nothingFor(matchId);
  const { point, undo, referee, applyEdit, confirm, backToScoring } = actions;
  return {
    view,
    pending,
    error,
    letCalled,
    point,
    undo,
    referee,
    applyEdit,
    confirm,
    backToScoring,
  };
}
