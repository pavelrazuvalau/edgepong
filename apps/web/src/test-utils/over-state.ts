import type { ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { foldMatch, type MatchRules, type OverState } from '@edgepong/domain/scoring';

/** The over state after `events` (A serves first, `left` at the left end), folded by the domain. */
export function overState(
  rules: MatchRules,
  events: readonly ScoreEvent[],
  left: Side = 'A',
): OverState {
  const folded = foldMatch(rules, [
    { type: 'match.started', firstServer: 'A', sides: { left } },
    ...events,
  ]);
  if (!folded.ok) throw new Error(JSON.stringify(folded.error));
  const state = folded.value;
  if (state.status !== 'finished' && state.status !== 'abandoned') {
    throw new Error(`the match is not over: ${state.status}`);
  }
  return state;
}
