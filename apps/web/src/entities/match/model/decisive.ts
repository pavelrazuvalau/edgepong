import {
  foldMatch,
  type MatchRules,
  type OverState,
  type ScoreEvent,
} from '@edgepong/domain/scoring';

/**
 * The state the match ends in when `next` follows the stored log, or null when it does not end it (or the rules
 * reject it, which the core will report). Answered by the domain's `foldMatch`, the same fold the core runs, so a
 * match-point rally, a card that awards the deciding penalty point and `match.abandoned` are all caught (§1
 * anti-goals: the client decides no scoring rule). Used to hold the decisive event for MT-7 confirmation.
 */
export function wouldFinish(
  rules: MatchRules,
  storedEvents: readonly ScoreEvent[],
  next: ScoreEvent,
): OverState | null {
  const folded = foldMatch(rules, [...storedEvents, next]);
  if (!folded.ok) return null;
  const state = folded.value;
  return state.status === 'finished' || state.status === 'abandoned' ? state : null;
}
