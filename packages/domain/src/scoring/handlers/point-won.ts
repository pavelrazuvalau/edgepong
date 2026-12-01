import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import { awardPoint } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type PointWon = Extract<ScoreEvent, { type: 'point.won' }>;

export const pointWon: Handler<PointWon> = (s, e, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  if (e.reason === 'expedite-13-returns' && !(s.expedite && e.side === s.receiver)) {
    return err(domainError('POINT_REASON_INVALID'));
  }
  const next = awardPoint(s, e.side, rules);
  // A closed game resets the counter inside `awardPoint`; otherwise this point was one more rally.
  const sameGame = next.games.length === s.games.length;
  return ok(
    sameGame ? { ...next, ralliesInGame: s.ralliesInGame + 1, lastRallyServer: s.server } : next,
  );
};
