import type { Side } from '@edgepong/domain';
import { useLayoutEffect, useRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { ServeBall } from '../../../shared/ui';
import { MOTION } from '../../../shared/ui/motion';
import { FOCUS_RING_INSET } from '../../../shared/ui/surface';
import { EASE_IN_OUT, usePlay } from '../../../shared/ui/table/use-play';

export type TossCourtProps = {
  names: { A: string; B: string };
  leftSide: Side;
  server: Side | null;
  /** The winner of the last lot, marked "Won the toss" while nobody serves yet. */
  lotWinner: Side | null;
  /** While the toss ball flies: it is drawn instead of the serve ball. */
  tossing: boolean;
  bounces: number | null;
  ball: Ref<HTMLSpanElement>;
  /** Changes on every change of ends: the halves slide past each other, as on the scorer. */
  swaps: number;
  onHalf: (side: Side) => void;
};

type HalfProps = {
  name: string;
  serving: boolean;
  wonToss: boolean;
  halfRef: (element: HTMLButtonElement | null) => void;
  onClick: () => void;
};

function Half({ name, serving, wonToss, halfRef, onClick }: HalfProps) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      ref={halfRef}
      aria-label={t('newMatch.toss.serves', { name })}
      aria-pressed={serving}
      onClick={onClick}
      className={cn(
        'font-text text-line flex min-h-touch min-w-0 flex-1 basis-0 cursor-pointer flex-col items-center justify-center gap-2 px-2 py-6',
        serving ? 'bg-table-deep/50' : 'active:bg-table-deep/40',
        FOCUS_RING_INSET.table,
      )}
    >
      <span title={name} className="text-title block max-w-full truncate font-semibold">
        {name}
      </span>
      <span className={cn('text-body', serving || wonToss ? 'font-bold' : 'opacity-90')}>
        {serving
          ? t('newMatch.toss.servesFirst')
          : wonToss
            ? t('newMatch.toss.wonToss')
            : t('newMatch.toss.tapToServe')}
      </span>
    </button>
  );
}

/** The halves' elements; when `swaps` changes they slide past each other (`move`, ease-in-out), as on the scorer. */
function useSwapSlide(swaps: number) {
  const play = usePlay();
  const halves = useRef<{ left: HTMLButtonElement | null; right: HTMLButtonElement | null }>({
    left: null,
    right: null,
  });
  const shownSwaps = useRef(swaps);
  useLayoutEffect(() => {
    if (shownSwaps.current === swaps) return;
    shownSwaps.current = swaps;
    const transition = { duration: MOTION.move / 1000, ease: EASE_IN_OUT };
    play(halves.current.left, { x: ['100%', '0%'] }, transition);
    play(halves.current.right, { x: ['-100%', '0%'] }, transition);
  }, [swaps, play]);
  return {
    left: (el: HTMLButtonElement | null) => {
      halves.current.left = el;
    },
    right: (el: HTMLButtonElement | null) => {
      halves.current.right = el;
    },
  };
}

/**
 * The table for the toss (spec §7.4 step 3, mock-up 10): each half is a toggle "<name> serves first", the net is
 * the centre line, the serve ball sits on the server's half (it slides when the server or the ends change). While
 * a toss flies, the toss ball starts on the left half and is moved by `useToss`; it carries `data-bounces` and
 * `data-flights` for the browser test.
 */
export function TossCourt({
  names,
  leftSide,
  server,
  lotWinner,
  tossing,
  bounces,
  ball,
  swaps,
  onHalf,
}: TossCourtProps) {
  const halves = useSwapSlide(swaps);
  const rightSide: Side = leftSide === 'A' ? 'B' : 'A';
  const serverEnd = server === null ? null : server === leftSide ? 'left' : 'right';
  return (
    <div className="border-line bg-table text-line rounded-control short:h-full relative flex h-56 min-h-48 w-full min-w-0 overflow-hidden border-2">
      <Half
        name={names[leftSide]}
        serving={server === leftSide}
        wonToss={server === null && lotWinner === leftSide}
        halfRef={halves.left}
        onClick={() => onHalf(leftSide)}
      />
      <Half
        name={names[rightSide]}
        serving={server === rightSide}
        wonToss={server === null && lotWinner === rightSide}
        halfRef={halves.right}
        onClick={() => onHalf(rightSide)}
      />
      <span
        aria-hidden="true"
        className="border-line pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-[3px]"
      />
      {tossing ? (
        <span className="pointer-events-none absolute inset-x-0 top-3 h-4">
          <span
            ref={ball}
            aria-hidden="true"
            data-testid="toss-ball"
            data-bounces={bounces ?? undefined}
            className="bg-ball absolute left-1/4 size-4 -translate-x-1/2 rounded-full"
          />
        </span>
      ) : serverEnd ? (
        <ServeBall side={serverEnd} />
      ) : null}
    </div>
  );
}
