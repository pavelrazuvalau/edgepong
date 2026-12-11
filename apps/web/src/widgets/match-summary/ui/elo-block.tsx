import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { Delta } from '../../../shared/ui';
import { MOTION } from '../../../shared/ui/motion';
import { usePlay } from '../../../shared/ui/table/use-play';
import type { Position, SummaryFacts } from '../model/summary-facts';
import type { EloPair } from '../model/summary-frame';
import { ELO_STEPS } from '../model/summary-sequence';

export type EloBlockProps = {
  names: SummaryFacts['names'];
  elo: EloPair;
  /** The Δ shows `step / ELO_STEPS` of its value while it counts. */
  step: number;
  /** "from → to" is shown. */
  settled: boolean;
};

const POSITIONS = ['left', 'right'] as const;
const EASE_OUT: [number, number, number, number] = [...MOTION.easeOut];

/** The rating change of both players in table order: slides up, Δ counts, then "1600 → 1612" fades in. */
export function EloBlock({ names, elo, step, settled }: EloBlockProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const play = usePlay();
  useLayoutEffect(() => {
    play(
      root.current,
      { y: [10, 0], opacity: [0, 1] },
      { duration: MOTION.move / 1000, ease: EASE_OUT },
    );
  }, [play]);
  return (
    <div
      ref={root}
      role="group"
      aria-label={t('summary.elo.title')}
      className="grid w-full grid-cols-2 gap-4"
    >
      {POSITIONS.map((position) => (
        <EloLine
          key={position}
          position={position}
          name={names[position]}
          delta={Math.round((elo[position].delta * step) / ELO_STEPS)}
          change={t('summary.elo.change', elo[position])}
          settled={settled}
        />
      ))}
    </div>
  );
}

type EloLineProps = {
  position: Position;
  name: string;
  delta: number;
  change: string;
  settled: boolean;
};

function EloLine({ position, name, delta, change, settled }: EloLineProps) {
  const to = useRef<HTMLSpanElement>(null);
  const was = useRef(settled);
  const play = usePlay();
  useLayoutEffect(() => {
    if (was.current === settled) return;
    was.current = settled;
    if (settled) play(to.current, { opacity: [0, 1] }, { duration: MOTION.quick / 1000 });
  }, [settled, play]);
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-0.5',
        position === 'left' ? 'items-start text-left' : 'items-end text-right',
      )}
    >
      <span title={name} className="text-body block max-w-full truncate">
        {name}
      </span>
      <Delta value={delta} surface="table" />
      <span
        ref={to}
        aria-hidden={settled ? undefined : true}
        className={cn('text-body tabular-nums', !settled && 'invisible')}
      >
        {change}
      </span>
    </div>
  );
}
