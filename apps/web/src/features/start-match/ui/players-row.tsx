import type { PlayerView } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { FOCUS_RING } from '../../../shared/ui/surface';

export type PlayersRowProps = {
  players: { A: PlayerView; B: PlayerView };
  onChangePlayer: (side: Side) => void;
};

/** "Anna vs Igor": each name is a button that goes back to the picker for that side (ellipsis, full name on hover). */
export function PlayersRow({ players, onChangePlayer }: PlayersRowProps) {
  const { t } = useTranslation();
  const slot = (side: Side) => {
    const name = players[side].displayName;
    return (
      <button
        type="button"
        onClick={() => onChangePlayer(side)}
        aria-label={t('newMatch.settings.changePlayer', { name })}
        title={name}
        className={cn(
          'border-rule bg-line text-ink text-lead rounded-card min-h-touch min-w-0 flex-1 basis-0 cursor-pointer truncate border-2 px-3 py-3 text-center font-semibold',
          FOCUS_RING.page,
        )}
      >
        {name}
      </button>
    );
  };
  return (
    <div
      role="group"
      aria-label={t('newMatch.settings.players')}
      className="flex min-w-0 items-center gap-2"
    >
      {slot('A')}
      <span aria-hidden="true" className="text-body shrink-0">
        {t('newMatch.settings.versus')}
      </span>
      {slot('B')}
    </div>
  );
}
