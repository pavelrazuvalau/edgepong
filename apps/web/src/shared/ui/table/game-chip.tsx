import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { cn } from '../../lib/utils';
import { MOTION } from '../motion';
import { usePlay } from './use-play';

export type GameChipProps = {
  a: number;
  b: number;
  /** The match winner took this game: bold, underlined, orange border, and a text for assistive technology. */
  won: boolean;
  /** False keeps the chip's place but hides it (a summary reveals chips one by one); it fades in when it turns true. */
  visible: boolean;
  /** False while there is no match winner yet: no won/lost wording. Default true. */
  decided?: boolean;
};

/** One finished game ("11:8") as a list item; render inside a `<ul>` (see GameChips). */
export function GameChip({ a, b, won, visible, decided = true }: GameChipProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLLIElement>(null);
  const shown = useRef(visible);
  const play = usePlay();
  useLayoutEffect(() => {
    if (shown.current === visible) return;
    shown.current = visible;
    if (visible) {
      play(ref.current, { opacity: [0, 1], scale: [0.8, 1] }, { duration: MOTION.quick / 1000 });
    }
  }, [visible, play]);
  return (
    <li ref={ref} aria-hidden={visible ? undefined : true} className={cn(!visible && 'invisible')}>
      <span
        data-won={won ? '' : undefined}
        className={cn(
          'font-display text-lead rounded-control inline-block border px-2 py-0.5 tabular-nums',
          won
            ? 'border-ball bg-line/10 font-extrabold underline decoration-2 underline-offset-4'
            : 'border-line/50 font-semibold',
        )}
      >
        {a}:{b}
      </span>
      {decided ? (
        <span className="sr-only">{won ? t('table.chipWon') : t('table.chipLost')}</span>
      ) : null}
    </li>
  );
}
