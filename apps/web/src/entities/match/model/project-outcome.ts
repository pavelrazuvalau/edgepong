import type { Side } from '@edgepong/domain';
import {
  foldMatch,
  type MatchOutcome,
  type MatchRules,
  type OverState,
  type ScoreEvent,
} from '@edgepong/domain/scoring';
import { pointsBetween } from './score-edit';

const point = (side: Side): ScoreEvent => ({ type: 'point.won', side });

/** The `match.abandoned` that ends a match not played to the end, or none for a played one. */
function ending(outcome: MatchOutcome): ScoreEvent[] {
  if (outcome.kind === 'played') return [];
  return [{ type: 'match.abandoned', reason: outcome.kind, winner: outcome.winner }];
}

/**
 * The state a match entered after the fact ends in (MT-2), for the summary (`SummaryInput.final`): every game's
 * points in play order (`pointsBetween`, the winner of a game scoring last) folded by the domain's `foldMatch`
 * from the start, A at the left end, so the games and the winner are the domain's, never the client's. `outcome`
 * must already be valid for `rules` (`validateResult`); one the fold rejects or that does not end the match is a
 * programming error and throws.
 */
export function projectOutcome(
  rules: MatchRules,
  outcome: MatchOutcome,
  firstServer: Side = 'A',
): OverState {
  const games = outcome.kind === 'walkover' ? [] : outcome.games;
  const events: ScoreEvent[] = [
    { type: 'match.started', firstServer, sides: { left: 'A' } },
    ...games.flatMap((to) => pointsBetween([0, 0], to).map(point)),
    ...ending(outcome),
  ];
  const folded = foldMatch(rules, events);
  if (!folded.ok) {
    throw new Error(`projectOutcome: the rules reject the outcome (${folded.error.code})`);
  }
  const state = folded.value;
  if (state.status !== 'finished' && state.status !== 'abandoned') {
    throw new Error(`projectOutcome: the outcome does not end the match (${state.status})`);
  }
  return state;
}
