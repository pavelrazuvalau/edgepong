import type { Side } from '@edgepong/domain';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { SummaryInput } from '../../../entities/match';
import type { PendingDecision, ScorerSession } from '../../../features/score-match';
import { useMediaQuery } from '../../../shared/lib/use-media-query';
import { InlineError } from '../../../shared/ui';
import { errorMessage } from '../model/error-message';
import { REMOTE_QUERY } from '../model/layout';
import { toSummary } from '../model/summary';
import { LiveScorer } from './live-scorer';

export type ScorerViewProps = {
  session: ScorerSession;
  names: Readonly<Record<Side, string>>;
  onFinished: (summary: SummaryInput) => void;
};

/**
 * The scorer over any `ScorerSession` (the real one in `ScorerScreen`, a fake in the catalog). Calls `onFinished`
 * once per held decision; it renders on and keeps the session (see `ScorerScreen`).
 */
export function ScorerView({ session, names, onFinished }: ScorerViewProps) {
  const { t } = useTranslation();
  const remote = useMediaQuery(REMOTE_QUERY);
  const { view, pending, error } = session;
  const finished = useEffectEvent((held: PendingDecision) => {
    if (view) onFinished(toSummary(view, held, names, session));
  });
  useEffect(() => {
    if (pending) finished(pending);
  }, [pending]);

  if (view === null) {
    return error ? (
      <InlineError message={errorMessage(t, error)} surface="table" />
    ) : (
      <p role="status" className="font-text text-body p-4">
        {t('scorer.loading')}
      </p>
    );
  }
  if (view.state === undefined) {
    return (
      <p role="status" className="font-text text-body p-4">
        {t('scorer.notLive')}
      </p>
    );
  }
  return <LiveScorer session={session} state={view.state} names={names} remote={remote} />;
}
