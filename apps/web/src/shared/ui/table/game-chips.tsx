import { useTranslation } from 'react-i18next';
import '../../i18n';
import { GameChip } from './game-chip';

export type GameChipsProps = {
  games: readonly { a: number; b: number }[];
  /** The match winner; chips of games they took are marked. `null`: nothing is marked yet. */
  winnerSide: 'A' | 'B' | null;
};

/** The finished games in order (1 to 7 fit; more wrap onto further lines). */
export function GameChips({ games, winnerSide }: GameChipsProps) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t('table.games')} className="flex flex-wrap justify-center gap-1.5">
      {games.map((game, i) => (
        <GameChip
          // games are an ordered, append-only list: the index is the identity
          key={i}
          a={game.a}
          b={game.b}
          won={winnerSide === 'A' ? game.a > game.b : winnerSide === 'B' && game.b > game.a}
          visible
          decided={winnerSide !== null}
        />
      ))}
    </ul>
  );
}
