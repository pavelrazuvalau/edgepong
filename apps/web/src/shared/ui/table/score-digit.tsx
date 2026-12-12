import { useLayoutEffect, useRef } from 'react';
import { cn } from '../../lib/utils';
import { MOTION } from '../motion';
import { usePlay } from './use-play';

export type ScoreDigitProps = {
  value: number;
  size: 'phone' | 'remote' | 'tv' | 'numeral' | 'court';
};

const SIZE: Record<ScoreDigitProps['size'], string> = {
  phone: 'text-score',
  remote: 'text-[length:min(9rem,24vw)]',
  tv: 'text-[22vmin]',
  /** Sized by the court half it sits in (a size container): as large as the half allows. */
  court: 'text-[length:clamp(3rem,min(88cqi,40cqb),40rem)]',
  /** The match summary's score (§4.2 `numeral`). */
  numeral: 'text-numeral',
};

/**
 * A score of up to two digits in a fixed two-character slot with tabular figures, so nothing jumps while counting
 * ("9" to "10", "23 : 21"). A new value pops up from below (`quick`); the first render and reduced motion show it still.
 */
export function ScoreDigit({ value, size }: ScoreDigitProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const play = usePlay();
  useLayoutEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    play(
      ref.current,
      { y: ['45%', '0%'], opacity: [0, 1] },
      { duration: MOTION.quick / 1000, ease: MOTION.easeOut },
    );
  }, [value, play]);
  return (
    <span
      ref={ref}
      className={cn(
        'font-display inline-block min-w-[2ch] text-center leading-[0.9] font-extrabold tabular-nums',
        SIZE[size],
      )}
    >
      {value}
    </span>
  );
}
