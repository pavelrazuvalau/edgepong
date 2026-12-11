import type { MatchOutcome } from '@edgepong/domain/scoring';
import { useState } from 'react';
import { EnterResultForm, useRecordResult } from '../../features/record-result';
import type { Settings } from '../../features/start-match';
import { MatchSummary } from '../../widgets/match-summary';

export type EnterResultStepProps = {
  leagueId: string;
  /** Player ids and names by side; stable objects (the summary input is memoized on them). */
  players: { readonly A: string; readonly B: string };
  names: { readonly A: string; readonly B: string };
  settings: Settings;
  onPlayAgain: () => void;
  onBackToLeague: () => void;
};

type SummaryProps = Omit<EnterResultStepProps, 'onPlayAgain' | 'onBackToLeague'> & {
  outcome: MatchOutcome;
  back: () => void;
  on: Pick<EnterResultStepProps, 'onPlayAgain' | 'onBackToLeague'>;
};

function EnteredSummary({ leagueId, players, names, settings, outcome, back, on }: SummaryProps) {
  const input = useRecordResult({
    leagueId,
    players,
    names,
    rules: settings.rules,
    rated: settings.rated,
    outcome,
    back,
  });
  return (
    <div data-surface="table" className="bg-table-deep text-line h-dvh">
      <MatchSummary input={input} onPlayAgain={on.onPlayAgain} onBackToLeague={on.onBackToLeague} />
    </div>
  );
}

/**
 * The enter-result form → summary. The form stays mounted (hidden) while the summary shows, so Back keeps the
 * typed games; Confirm records the result (`useRecordResult`).
 */
export function EnterResultStep({ onPlayAgain, onBackToLeague, ...match }: EnterResultStepProps) {
  const [outcome, setOutcome] = useState<MatchOutcome | null>(null);
  const [back] = useState(() => () => setOutcome(null));
  return (
    <>
      <div className="bg-page text-ink grid min-h-dvh" hidden={outcome !== null}>
        <EnterResultForm rules={match.settings.rules} names={match.names} onContinue={setOutcome} />
      </div>
      {outcome === null ? null : (
        <EnteredSummary
          {...match}
          outcome={outcome}
          back={back}
          on={{ onPlayAgain, onBackToLeague }}
        />
      )}
    </>
  );
}
