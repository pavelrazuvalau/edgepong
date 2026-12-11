import type { MatchView } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useEffect, useEffectEvent } from 'react';
import type { SummaryInput } from '../../../entities/match';
import type { PendingDecision, ScorerSession } from '../../../features/score-match';
import { toSummary } from './summary';

/**
 * Hands a held decision over to the summary: calls `onFinished` once per held decision, with the sides as the court
 * shows them (`court.leftSide`, see `toSummary`).
 */
export function useHandOver(
  session: ScorerSession,
  court: {
    readonly view: MatchView;
    readonly names: SummaryInput['names'];
    readonly leftSide: Side;
  },
  onFinished: (summary: SummaryInput) => void,
): void {
  const finished = useEffectEvent((held: PendingDecision) => {
    onFinished(toSummary(court.view, held, session, court));
  });
  const { pending } = session;
  useEffect(() => {
    if (pending) finished(pending);
  }, [pending]);
}
