import type { MatchView, ScoreEvent } from '@edgepong/contracts';
import { unplayed } from '../../../entities/match';

/**
 * The log a session folds from when it opens `view`: for a live match at its start, a `match.started` with the
 * opening server and left end the core folded (equal to the stored start for every rule that decides how the
 * match ends); for a match no longer live, nothing (the core refuses its events). A live match past its start
 * cannot be rebuilt from its state: that throws (see `useScorerSession`). Events stored before the first point
 * (`let.called`, `server.corrected`, `sides.swapped`) leave it "at its start" and are not rebuilt: only their effect
 * on the server and left end is, which is all that decides how the match ends — except that a let makes the match
 * played, so Walkover is gone (`ScorerSession.letCalled`). A remounted session does not see them as events (it
 * cannot undo them locally by name, the core still can; it offers Walkover after a let-only start: audit D13); a
 * core query for a live match's events would fix that (planned with the local client, LM-1).
 */
export function openingLog(view: MatchView): ScoreEvent[] {
  const { state } = view;
  if (state === undefined) return [];
  if (!unplayed(state)) {
    throw new Error(
      `match ${view.id} is not at its start: resuming a live match needs a core query for its events (not built yet)`,
    );
  }
  return [{ type: 'match.started', firstServer: state.server, sides: { left: state.leftEnd } }];
}
