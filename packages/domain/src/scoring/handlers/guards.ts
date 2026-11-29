import type { DomainError } from '../../shared/domain-error.js';
import { domainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type { ScoreEvent, ScoringErrorCode } from '../events.js';
import type { FoldState } from '../fold-state.js';

/** The match has ended (won on points or abandoned). */
export const isOver = (s: FoldState): boolean =>
  s.status === 'finished' || s.status === 'abandoned';

/** Guard for events that need a match in play. */
export function requireInPlay(s: FoldState): Result<FoldState, DomainError<ScoringErrorCode>> {
  if (s.status === 'not-started') return err(domainError('MATCH_NOT_STARTED'));
  if (isOver(s)) return err(domainError('MATCH_FINISHED'));
  return ok(s);
}

/**
 * Suspension gate, run by the fold before every handler: after a red card only the referee's
 * `match.abandoned` is accepted (`event.undone` is resolved earlier and never reaches the fold).
 */
export function requireNotSuspended(
  s: FoldState,
  type: ScoreEvent['type'],
): Result<FoldState, DomainError<ScoringErrorCode>> {
  if (s.suspendedBy !== null && type !== 'match.abandoned') {
    return err(domainError('MATCH_SUSPENDED'));
  }
  return ok(s);
}
