import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import type { Side } from '../../shared/side.js';
import { withScoreFlags } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { FoldState } from '../fold-state.js';
import type { GameScore, MatchOutcome } from '../outcome.js';
import type { Handler } from './handler.js';
import { isOver } from './guards.js';

type MatchAbandoned = Extract<ScoreEvent, { type: 'match.abandoned' }>;

/** Completed games plus the game in play when a point was already scored in it. */
function gamesAtStop(s: FoldState): readonly GameScore[] {
  return s.current[0] + s.current[1] > 0 ? [...s.games, s.current] : s.games;
}

function outcomeOf(
  s: FoldState,
  reason: Exclude<MatchAbandoned['reason'], 'other'>,
  winner: Side,
): MatchOutcome {
  if (reason === 'walkover') return { kind: 'walkover', winner };
  return { kind: reason, winner, games: gamesAtStop(s) };
}

/**
 * Ends the match without playing it out. Accepted in play and while suspended by a red card;
 * a walkover is also valid before `match.started`. `other` has no winner and no outcome.
 */
export const matchAbandoned: Handler<MatchAbandoned> = (s, e, rules) => {
  if (isOver(s)) return err(domainError('MATCH_FINISHED'));
  if (s.status === 'not-started' && e.reason !== 'walkover') {
    return err(domainError('MATCH_NOT_STARTED'));
  }
  const ended = { ...s, status: 'abandoned' as const, suspendedBy: null };
  if (e.reason === 'other') {
    return ok(withScoreFlags({ ...ended, winner: null, outcome: null }, rules));
  }
  if (e.winner === undefined) return err(domainError('WINNER_REQUIRED'));
  return ok(
    withScoreFlags(
      { ...ended, winner: e.winner, outcome: outcomeOf(s, e.reason, e.winner) },
      rules,
    ),
  );
};
