import type { LiveMatchState } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Court, GameEndOverlay } from '../../../shared/ui';
import { marksOf, other } from '../model/referee-rules';
import type { Ends, GameEnd } from '../model/use-ends';

export type CourtAreaProps = {
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  ends: Ends;
  remote: boolean;
  onPoint: (side: Side) => void;
};

/** The game-end card's lines, in the court's order (left : right) as it was when the game ended. */
function useGameEndText(state: LiveMatchState, names: CourtAreaProps['names'], left: Side) {
  const { t } = useTranslation();
  return (ended: GameEnd) => {
    const right = other(left);
    const at = (side: Side) => (side === 'A' ? 0 : 1);
    const detail = t('scorer.gameDetail', {
      left: ended.score[at(left)],
      right: ended.score[at(right)],
      gamesLeft: state.gamesWon[left],
      gamesRight: state.gamesWon[right],
    });
    return {
      title: t('scorer.gameTo', { name: names[ended.winner] }),
      detail: ended.changeEnds ? `${detail} · ${t('scorer.changeEnds')}` : detail,
    };
  };
}

/**
 * The court with the game-end card over it. While the card shows, the court is `inert` (Enter on a half cannot
 * score behind it); "Next game" returns focus to the left half once the court is live again.
 */
export function CourtArea({ state, names, ends, remote, onPoint }: CourtAreaProps) {
  const { t } = useTranslation();
  const gameEndText = useGameEndText(state, names, ends.left);
  const box = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (ends.ended !== null || !refocus.current) return;
    refocus.current = false;
    box.current?.querySelector('button')?.focus();
  }, [ends.ended]);

  const left = ends.left;
  const right = other(left);
  const half = (side: Side) => ({
    name: names[side],
    points: state.current[side === 'A' ? 0 : 1],
    gamesWon: state.gamesWon[side],
    marks: marksOf(state, side),
  });
  const ended = ends.ended ? gameEndText(ends.ended) : null;
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div ref={box} inert={ended !== null} className="flex min-h-0 min-w-0 flex-1">
        <Court
          left={half(left)}
          right={half(right)}
          server={state.server === left ? 'left' : 'right'}
          swapKey={ends.swapKey}
          size={remote ? 'remote' : 'phone'}
          onPoint={(at) => onPoint(at === 'left' ? left : right)}
        />
      </div>
      {ended ? (
        <GameEndOverlay
          title={ended.title}
          detail={ended.detail}
          actionLabel={t('scorer.nextGame')}
          onAction={() => {
            refocus.current = true;
            ends.next();
          }}
        />
      ) : null}
    </div>
  );
}
