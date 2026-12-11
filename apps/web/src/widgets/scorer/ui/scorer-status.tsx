import type { AppCoreError } from '@edgepong/app-core';
import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { errorMessage } from '../model/error-message';
import { ExpediteCounter } from './expedite-counter';

export type ScorerStatusProps = {
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  error: AppCoreError | null;
  onEvent: (event: ScoreEvent) => void;
};

/** Above the controls: the core's last refusal, a red-card suspension, and the expedite counter while it is on. */
export function ScorerStatus({ state, names, error, onEvent }: ScorerStatusProps) {
  const { t } = useTranslation();
  return (
    <>
      {error ? (
        <p role="alert" className="text-body font-semibold break-words">
          {errorMessage(t, error)}
        </p>
      ) : null}
      {state.suspendedBy ? (
        <p role="status" className="text-body break-words">
          {t('scorer.suspended', { name: names[state.suspendedBy] })}
        </p>
      ) : null}
      {state.expedite ? (
        <ExpediteCounter
          receiverName={names[state.receiver]}
          resetKey={`${state.games.length}:${state.current[0]}:${state.current[1]}`}
          onThirteen={() =>
            onEvent({ type: 'point.won', side: state.receiver, reason: 'expedite-13-returns' })
          }
        />
      ) : null}
    </>
  );
}
