import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { MOTION } from '../motion';
import { EASE_IN_OUT, usePlay } from './use-play';

export type ServeBallProps = { side: 'left' | 'right' };

/**
 * The orange serve marker on the server's half. It fills the width of a positioned parent (the court) and sits
 * at the centre of the left or right half; when the side changes it slides over (`move`, ease-in-out).
 */
export function ServeBall({ side }: ServeBallProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(side);
  const play = usePlay();
  useEffect(() => {
    if (shown.current === side) return;
    shown.current = side;
    const ball = ref.current;
    const half = (ball?.parentElement?.clientWidth ?? 0) / 2;
    play(
      ball,
      { x: [side === 'right' ? -half : half, 0] },
      { duration: MOTION.move / 1000, ease: EASE_IN_OUT },
    );
  }, [side, play]);
  return (
    <span className="pointer-events-none absolute inset-x-0 top-3 h-4">
      <span
        ref={ref}
        role="img"
        aria-label={t('table.serving')}
        data-side={side}
        className={
          side === 'left'
            ? 'absolute left-1/4 size-4 -translate-x-1/2 rounded-full bg-ball'
            : 'absolute left-3/4 size-4 -translate-x-1/2 rounded-full bg-ball'
        }
      />
    </span>
  );
}
