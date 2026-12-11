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
  /** Lets called so far: a replayed rally restarts the return count. */
  lets: number;
  onEvent: (event: ScoreEvent) => void;
};

/** Above the controls: the core's last refusal, a red-card suspension, and the expedite counter while it is on. */
export function ScorerStatus({ state, names, error, lets, onEvent }: ScorerStatusProps) {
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
          // any end of a rally (a point, a let) or a new receiver (a server correction) starts the count again
          resetKey={`${state.games.length}:${state.current[0]}:${state.current[1]}:${lets}:${state.receiver}`}
          onThirteen={() =>
            onEvent({ type: 'point.won', side: state.receiver, reason: 'expedite-13-returns' })
          }
        />
      ) : null}
    </>
  );
}
