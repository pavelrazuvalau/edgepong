import type { MatchView } from '@edgepong/contracts';
import type { SummaryInput } from '../../../entities/match';
import type { PendingDecision, ScorerSession } from '../../../features/score-match';

/** The summary's input for a held decision: nothing is stored yet; `confirm` and `back` are the session's. */
export function toSummary(
  view: MatchView,
  pending: PendingDecision,
  names: SummaryInput['names'],
  session: Pick<ScorerSession, 'confirm' | 'backToScoring'>,
): SummaryInput {
  return {
    names,
    // The court as last shown; an over state keeps its last left end too (null only for a walkover before
    // the start, which a scorer never holds).
    leftSide: view.state?.leftEnd ?? pending.final.leftEnd ?? 'A',
    final: pending.final,
    rated: view.rated,
    leagueId: view.leagueId,
    players: { A: view.a, B: view.b },
    confirm: session.confirm,
    back: session.backToScoring,
  };
}
