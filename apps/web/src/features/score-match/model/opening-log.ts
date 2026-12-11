import type { LiveMatchState, MatchView, ScoreEvent } from '@edgepong/contracts';

const untouched = (card: LiveMatchState['cards']['A']): boolean =>
  !card.warned && card.yellowReds === 0 && card.penaltyPointsAwarded === 0;

/** Nothing has happened yet that changes how the match can end: no point, card, timeout, expedite or suspension. */
function atStart(state: LiveMatchState): boolean {
  return (
    state.games.length === 0 &&
    state.current[0] === 0 &&
    state.current[1] === 0 &&
    !state.timeoutsUsed.A &&
    !state.timeoutsUsed.B &&
    untouched(state.cards.A) &&
    untouched(state.cards.B) &&
    !state.expedite &&
    state.suspendedBy === null
  );
}

/**
 * The log a session folds from when it opens `view`: for a live match at its start, a `match.started` with the
 * opening server and left end the core folded (equal to the stored start for every rule that decides how the
 * match ends); for a match no longer live, nothing (the core refuses its events). A live match past its start
 * cannot be rebuilt from its state: that throws (see `useScorerSession`). Events stored before the first point
 * (`let.called`, `server.corrected`, `sides.swapped`) leave it "at its start" and are not rebuilt: only their effect
 * on the server and left end is, which is all that decides how the match ends. A remounted session does not see them
 * as events (e.g. it cannot undo them locally by name; the core still can); the Phase 6 events query fixes that.
 */
export function openingLog(view: MatchView): ScoreEvent[] {
  const { state } = view;
  if (state === undefined) return [];
  if (!atStart(state)) {
    throw new Error(
      `match ${view.id} is not at its start: resuming a live match needs a core query for its events (Phase 6)`,
    );
  }
  return [{ type: 'match.started', firstServer: state.server, sides: { left: state.leftEnd } }];
}
