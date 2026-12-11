import type { MatchView } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import type { SummaryInput } from '../../../entities/match';
import type { PendingDecision, ScorerSession } from '../../../features/score-match';

/**
 * The summary's input for a held decision: nothing is stored yet; `confirm` and `back` are the session's.
 * `court.leftSide` is the side the court showed on the left (`useEnds().left`): during the game-end pause the old
 * ends, not the state's.
 */
export function toSummary(
  view: MatchView,
  pending: PendingDecision,
  session: Pick<ScorerSession, 'confirm' | 'backToScoring'>,
  court: { readonly names: SummaryInput['names']; readonly leftSide: Side },
): SummaryInput {
  const { names, leftSide } = court;
  return {
    names,
    leftSide,
    final: pending.final,
    rated: view.rated,
    leagueId: view.leagueId,
    players: { A: view.a, B: view.b },
    confirm: session.confirm,
    back: session.backToScoring,
  };
}
