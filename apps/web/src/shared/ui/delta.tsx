import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';
import type { Surface } from './surface';

export type DeltaProps = { value: number; surface: Surface };

const UP: Record<Surface, string> = { page: 'text-up', table: 'text-up-dark' };
const DOWN: Record<Surface, string> = { page: 'text-down', table: 'text-down-dark' };
const NEUTRAL: Record<Surface, string> = { page: 'text-ink', table: 'text-line' };

/** Rating change: glyph and sign carry the direction, the colour only reinforces it (spec §4.1). */
export function Delta({ value, surface }: DeltaProps) {
  const { t } = useTranslation();
  const amount = Math.abs(value);
  const [text, label, colour] =
    value > 0
      ? [`▲${amount}`, t('structure.delta.up', { value: amount }), UP[surface]]
      : value < 0
        ? [`▼${amount}`, t('structure.delta.down', { value: amount }), DOWN[surface]]
        : ['0', t('structure.delta.none'), NEUTRAL[surface]];
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('font-display text-lead font-bold whitespace-nowrap tabular-nums', colour)}
    >
      {text}
    </span>
  );
}
