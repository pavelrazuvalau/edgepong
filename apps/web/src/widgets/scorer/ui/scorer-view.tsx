import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { SummaryInput } from '../../../entities/match';
import type { ScorerSession } from '../../../features/score-match';
import { useMediaQuery } from '../../../shared/lib/use-media-query';
import { InlineError } from '../../../shared/ui';
import { REMOTE_QUERY } from '../model/layout';
import { LiveScorer } from './live-scorer';

export type ScorerViewProps = {
  session: ScorerSession;
  names: Readonly<Record<Side, string>>;
  onFinished: (summary: SummaryInput) => void;
};

/**
 * The scorer over any `ScorerSession` (the real one in `ScorerScreen`, a fake in the catalog). `LiveScorer` calls
 * `onFinished` once per held decision; it renders on and keeps the session (see `ScorerScreen`).
 */
export function ScorerView({ session, names, onFinished }: ScorerViewProps) {
  const { t } = useTranslation();
  const remote = useMediaQuery(REMOTE_QUERY);
  const { view, error } = session;

  if (view === null) {
    return error ? (
      <InlineError message={t('scorer.loadFailed', { code: error.code })} surface="table" />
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
  return (
    <LiveScorer
      session={session}
      view={view}
      state={view.state}
      names={names}
      remote={remote}
      onFinished={onFinished}
    />
  );
}
