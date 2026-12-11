import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { GameChip } from '../../../shared/ui';
import type { SummaryFacts } from '../model/summary-facts';

export type SummaryGamesProps = { facts: SummaryFacts; revealed: number };

/** The games in table order; the first `revealed` show (one per story beat), the rest keep their places. */
export function SummaryGames({ facts, revealed }: SummaryGamesProps) {
  const { t } = useTranslation();
  if (facts.games.length === 0) return null;
  return (
    <ul aria-label={t('table.games')} className="flex flex-wrap justify-center gap-1.5">
      {facts.games.map((game, i) => (
        <GameChip
          // the games of a finished match never change: the index is the identity
          key={i}
          a={game.left}
          b={game.right}
          won={game.won}
          visible={i < revealed}
          decided={facts.winner !== null}
        />
      ))}
    </ul>
  );
}
