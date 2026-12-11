import type { LiveMatchState } from '@edgepong/contracts';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';

/** The line above the court: the format and the game in play ("Best of 3 · Game 2"). */
export function ScorerHeader({ state }: { state: LiveMatchState }) {
  const { t } = useTranslation();
  return (
    <p className="text-body text-line/80 truncate">
      {t('scorer.format', { count: state.rules.gamesToWin * 2 - 1 })}
      {' · '}
      {t('scorer.game', { n: state.games.length + 1 })}
    </p>
  );
}
