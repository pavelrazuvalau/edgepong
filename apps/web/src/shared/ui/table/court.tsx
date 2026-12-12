import { useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { cn } from '../../lib/utils';
import { MOTION } from '../motion';
import { FOCUS_RING_INSET } from '../surface';
import { CourtMark, type CourtMarkKind } from './court-mark';
import { ScoreDigit, type ScoreDigitProps } from './score-digit';
import { ServeBall } from './serve-ball';
import { EASE_IN_OUT, usePlay } from './use-play';

export type CourtSide = {
  name: string;
  points: number;
  gamesWon: number;
  marks?: readonly CourtMarkKind[];
};

export type CourtProps = {
  left: CourtSide;
  right: CourtSide;
  server: 'left' | 'right' | null;
  /** Change it when the ends change: the halves slide past each other (the caller also swaps `left` and `right`). */
  swapKey: number;
  onPoint?: (side: 'left' | 'right') => void;
  /** Digit size; by default sized by the court half. */
  size?: ScoreDigitProps['size'];
  /** The games chip on the net (left : right); off for a one-game match. */
  showGames?: boolean;
};

/** The most characters (graphemes) of a name the court shows; a longer name ends with "…". */
const NAME_LIMIT = 12;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

const graphemesOf = (text: string): string[] =>
  Array.from(graphemes.segment(text), (s) => s.segment);

function limitName(name: string): string {
  const parts = graphemesOf(name);
  return parts.length <= NAME_LIMIT
    ? name
    : `${parts
        .slice(0, NAME_LIMIT - 1)
        .join('')
        .trimEnd()}…`;
}

/**
 * Name sizes in steps of the shown length: each step is as large as that many characters allow in the half
 * (about 0.5 em per character of Fira Sans Condensed), so a short pair is large and a long one still fits one line.
 */
const NAME_STEPS = [
  { upTo: 6, className: 'text-[length:clamp(0.875rem,min(24cqi,10cqb),6rem)]' },
  { upTo: 9, className: 'text-[length:clamp(0.875rem,min(19cqi,9cqb),5rem)]' },
  { upTo: NAME_LIMIT, className: 'text-[length:clamp(0.875rem,min(14.5cqi,8cqb),4rem)]' },
] as const;

/** The step both halves use: the one that fits the longer of the two shown names. */
function nameStep(left: string, right: string): string {
  const longest = Math.max(
    graphemesOf(limitName(left)).length,
    graphemesOf(limitName(right)).length,
  );
  return (NAME_STEPS.find((step) => longest <= step.upTo) ?? NAME_STEPS[2]).className;
}

type HalfProps = {
  side: 'left' | 'right';
  data: CourtSide;
  describedBy: string;
  size: NonNullable<CourtProps['size']>;
  nameClass: string;
  halfRef: (element: HTMLButtonElement | null) => void;
  onPoint: CourtProps['onPoint'];
};

function Half({ side, data, describedBy, size, nameClass, halfRef, onPoint }: HalfProps) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      ref={halfRef}
      aria-label={t('table.point', { name: data.name })}
      aria-describedby={describedBy}
      onClick={() => onPoint?.(side)}
      className={cn(
        'font-text text-line flex min-h-touch min-w-0 flex-1 basis-0 cursor-pointer flex-col items-center justify-center gap-[clamp(0.25rem,2cqb,1.5rem)] px-2 py-6 [container-type:size] active:bg-table-deep/40',
        FOCUS_RING_INSET.table,
      )}
    >
      {/* one line of at most NAME_LIMIT characters, in the size step both halves share */}
      <span
        title={data.name}
        className={cn(
          'font-display block max-w-full truncate leading-tight font-semibold',
          nameClass,
        )}
      >
        {limitName(data.name)}
      </span>
      <ScoreDigit value={data.points} size={size} />
      {/* the marks row is always there and one line high, so a card does not lift one half or reach the chip */}
      <span className="flex h-[1.15em] flex-nowrap items-end justify-center gap-[0.35em] text-[length:clamp(1rem,min(17cqi,7cqb),2.5rem)]">
        {data.marks?.map((kind, i) => (
          <CourtMark key={`${kind}-${i}`} kind={kind} />
        ))}
      </span>
    </button>
  );
}

/**
 * Games won, straddling the net at the near end: the left number is the left player's, so it reads like the court.
 * Two boxes, one each side of the centre line, with the net drawn over them, so the net itself is the divider.
 * Decorative for assistive technology (each half's description says the games won); taps pass through to the halves.
 */
function GamesChip({ left, right }: { left: number; right: number }) {
  const box =
    'border-line bg-table-deep text-line font-display pointer-events-none absolute bottom-[clamp(0.5rem,3cqb,2rem)] min-w-[1.6em] border-2 px-[0.2em] py-[0.15em] text-center text-[length:clamp(1.5rem,min(9cqi,7cqb),5rem)] leading-none font-extrabold tabular-nums';
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="games-left"
        className={cn(box, 'rounded-l-control right-1/2 border-r-0')}
      >
        {left}
      </span>
      <span
        aria-hidden="true"
        data-testid="games-right"
        className={cn(box, 'rounded-r-control left-1/2 border-l-0')}
      >
        {right}
      </span>
    </>
  );
}

/**
 * The table seen from the net: two halves, each one "+1" button, with the net as the centre line. The left half
 * is the player standing on the left. On `swapKey` change the two buttons stay mounted (focus is kept) and their
 * contents slide past each other; the serve ball follows `server`. Reduced motion: no movement.
 * The score and the serve are the buttons' description; the name is the accessible name ("Point to Anna").
 */
export function Court({
  left,
  right,
  server,
  swapKey,
  onPoint,
  size = 'court',
  showGames = true,
}: CourtProps) {
  const { t } = useTranslation();
  const uid = useId();
  const play = usePlay();
  const halves = useRef<{ left: HTMLButtonElement | null; right: HTMLButtonElement | null }>({
    left: null,
    right: null,
  });
  const shownKey = useRef(swapKey);
  useLayoutEffect(() => {
    if (shownKey.current === swapKey) return;
    shownKey.current = swapKey;
    const transition = { duration: MOTION.move / 1000, ease: EASE_IN_OUT };
    play(halves.current.left, { x: ['100%', '0%'] }, transition);
    play(halves.current.right, { x: ['-100%', '0%'] }, transition);
  }, [swapKey, play]);

  const nameClass = nameStep(left.name, right.name);
  const scoreId = (side: 'left' | 'right') => `${uid}-${side}`;
  const description = (side: 'left' | 'right', data: CourtSide) => {
    const score = t('table.score', { points: data.points, count: data.gamesWon });
    return server === side ? `${score} ${t('table.serving')}` : score;
  };

  return (
    <div className="border-line bg-table text-line rounded-control relative flex h-full min-h-48 w-full min-w-0 overflow-hidden border-2 [container-type:size]">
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
        nameClass={nameClass}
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
        nameClass={nameClass}
        halfRef={(el) => {
          halves.current.right = el;
        }}
        onPoint={onPoint}
      />
      {showGames ? <GamesChip left={left.gamesWon} right={right.gamesWon} /> : null}
      <span
        aria-hidden="true"
        data-testid="net"
        className="border-line pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-[3px]"
      />
      {server ? <ServeBall side={server} /> : null}
    </div>
  );
}
