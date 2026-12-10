import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { cn } from '../../lib/utils';
import { Badge, type BadgeKind } from '../badge';
import { MOTION } from '../motion';
import { FOCUS_RING } from '../surface';
import { ScoreDigit, type ScoreDigitProps } from './score-digit';
import { ServeBall } from './serve-ball';
import { EASE_IN_OUT, usePlay } from './use-play';

export type CourtSide = {
  name: string;
  points: number;
  gamesWon: number;
  marks?: readonly BadgeKind[];
};

export type CourtProps = {
  left: CourtSide;
  right: CourtSide;
  server: 'left' | 'right' | null;
  /** Change it when the ends change: the halves slide past each other (the caller also swaps `left` and `right`). */
  swapKey: number;
  onPoint?: (side: 'left' | 'right') => void;
  /** Digit size; `phone` unless the screen is a remote or TV layout. */
  size?: ScoreDigitProps['size'];
};

type HalfProps = {
  side: 'left' | 'right';
  data: CourtSide;
  describedBy: string;
  size: NonNullable<CourtProps['size']>;
  halfRef: (element: HTMLButtonElement | null) => void;
  onPoint: CourtProps['onPoint'];
};

function Half({ side, data, describedBy, size, halfRef, onPoint }: HalfProps) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      ref={halfRef}
      aria-label={t('table.point', { name: data.name })}
      aria-describedby={describedBy}
      onClick={() => onPoint?.(side)}
      className={cn(
        'font-text text-line flex min-h-touch min-w-0 flex-1 basis-0 cursor-pointer flex-col items-center justify-center gap-2 px-2 py-6 active:bg-table-deep/40',
        'focus-visible:-outline-offset-4',
        FOCUS_RING.table,
      )}
    >
      <span title={data.name} className="text-lead block max-w-full truncate font-semibold">
        {data.name}
      </span>
      <ScoreDigit value={data.points} size={size} />
      <span className="text-body">{t('table.gamesWon', { count: data.gamesWon })}</span>
      {data.marks?.length ? (
        <span className="flex flex-wrap justify-center gap-1">
          {data.marks.map((kind, i) => (
            <Badge key={`${kind}-${i}`} kind={kind} />
          ))}
        </span>
      ) : null}
    </button>
  );
}

/**
 * The table seen from the net: two halves, each one "+1" button, with the net as the centre line. The left half
 * is the player standing on the left. On `swapKey` change the two buttons stay mounted (focus is kept) and their
 * contents slide past each other; the serve ball follows `server`. Reduced motion: no movement.
 * The score and the serve are the buttons' description; the name is the accessible name ("Point to Anna").
 */
export function Court({ left, right, server, swapKey, onPoint, size = 'phone' }: CourtProps) {
  const { t } = useTranslation();
  const uid = useId();
  const play = usePlay();
  const halves = useRef<{ left: HTMLButtonElement | null; right: HTMLButtonElement | null }>({
    left: null,
    right: null,
  });
  const shownKey = useRef(swapKey);
  useEffect(() => {
    if (shownKey.current === swapKey) return;
    shownKey.current = swapKey;
    const transition = { duration: MOTION.move / 1000, ease: EASE_IN_OUT };
    play(halves.current.left, { x: ['100%', '0%'] }, transition);
    play(halves.current.right, { x: ['-100%', '0%'] }, transition);
  }, [swapKey, play]);

  const scoreId = (side: 'left' | 'right') => `${uid}-${side}`;
  const description = (side: 'left' | 'right', data: CourtSide) => {
    const score = t('table.score', { points: data.points, count: data.gamesWon });
    return server === side ? `${score} ${t('table.serving')}` : score;
  };

  return (
    <div className="border-line bg-table text-line rounded-control relative flex h-full min-h-48 w-full min-w-0 overflow-hidden border-2">
      <span id={scoreId('left')} className="sr-only">
        {description('left', left)}
      </span>
      <span id={scoreId('right')} className="sr-only">
        {description('right', right)}
      </span>
      <Half
        side="left"
        data={left}
        describedBy={scoreId('left')}
        size={size}
        halfRef={(el) => {
          halves.current.left = el;
        }}
        onPoint={onPoint}
      />
      <Half
        side="right"
        data={right}
        describedBy={scoreId('right')}
        size={size}
        halfRef={(el) => {
          halves.current.right = el;
        }}
        onPoint={onPoint}
      />
      <span
        aria-hidden="true"
        className="border-line pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-[3px]"
      />
      {server ? <ServeBall side={server} /> : null}
    </div>
  );
}
