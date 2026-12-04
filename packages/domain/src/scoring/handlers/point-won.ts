import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import { awardPoint } from '../award-point.js';
import type { PointReason, ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type PointWon = Extract<ScoreEvent, { type: 'point.won' }>;

/**
 * Penalty points are derived from `card.issued`, never scored as a rally. The event type already
 * excludes 'penalty'; this check rejects a stored or wire event carrying it anyway. Unknown reason strings
 * are not checked here: they belong to the boundary schema (`@edgepong/contracts`, server phase).
 */
const isPenalty = (reason: PointReason | undefined): boolean => reason === 'penalty';

export const pointWon: Handler<PointWon> = (s, e, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  const expediteReturnsMisused =
    e.reason === 'expedite-13-returns' && !(s.expedite && e.side === s.receiver);
  if (e.reason !== undefined && (isPenalty(e.reason) || expediteReturnsMisused)) {
    return err(domainError('POINT_REASON_INVALID', { reason: e.reason }));
  }
  const next = awardPoint(s, e.side, rules);
  // A closed game resets the counter inside `awardPoint`; otherwise this point was one more rally.
  const sameGame = next.games.length === s.games.length;
  return ok(
    sameGame ? { ...next, ralliesInGame: s.ralliesInGame + 1, lastRallyServer: s.server } : next,
  );
};
