import { useMemo, useState } from 'react';
import type { SummaryInput } from '../../entities/match';
import { MatchSummary } from '../../widgets/match-summary';
import { ScorerScreen } from '../../widgets/scorer';

export type LiveMatchStepProps = {
  matchId: string;
  names: { readonly A: string; readonly B: string };
  onPlayAgain: () => void;
  onBackToLeague: () => void;
};

/**
 * Scorer → summary for one started match. The scorer stays mounted (hidden) while the summary shows: the session
 * lives in it and holds the decisive point, so Back to scoring drops that point and returns to the same session.
 */
export function LiveMatchStep({ matchId, names, onPlayAgain, onBackToLeague }: LiveMatchStepProps) {
  const [held, setHeld] = useState<SummaryInput | null>(null);
  const input = useMemo<SummaryInput | null>(
    () =>
      held === null
        ? null
        : {
            ...held,
            back: () => {
              held.back();
              setHeld(null);
            },
          },
    [held],
  );
  return (
    <>
      <div className="h-dvh" hidden={input !== null}>
        <ScorerScreen matchId={matchId} names={names} onFinished={setHeld} />
      </div>
      {input === null ? null : (
        <div className="h-dvh">
          <MatchSummary input={input} onPlayAgain={onPlayAgain} onBackToLeague={onBackToLeague} />
        </div>
      )}
    </>
  );
}
