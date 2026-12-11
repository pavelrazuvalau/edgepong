import type { GameScore } from '@edgepong/domain/scoring';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button } from '../../../shared/ui';

export type FinishedGamesProps = {
  games: readonly GameScore[];
  /** Offers "Remove" on the last game (one the form closed, not a stored one). */
  onRemoveLast?: (() => void) | undefined;
};

/** The edit form's finished games as read-only rows "11 : 8" (A : B). */
export function FinishedGames({ games, onRemoveLast }: FinishedGamesProps) {
  const { t } = useTranslation();
  if (games.length === 0) return null;
  return (
    <ul aria-label={t('scorer.edit.finished')} className="flex flex-col">
      {games.map((game, i) => (
        // games are an ordered list: the index is the identity
        <li key={i} className="flex min-h-touch items-center gap-3 border-b border-rule">
          <span className="text-body flex-1">{t('scorer.edit.game', { n: i + 1 })}</span>
          <span className="font-display text-title font-bold tabular-nums">
            {`${game[0]} : ${game[1]}`}
          </span>
          {onRemoveLast && i === games.length - 1 ? (
            <Button
              variant="quiet"
              aria-label={t('scorer.edit.remove', { n: i + 1 })}
              onClick={onRemoveLast}
            >
              {t('scorer.edit.removeShort')}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
