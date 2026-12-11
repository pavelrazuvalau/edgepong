import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';

export type BadgeKind = 'you' | 'lot' | 'yellow' | 'yellow-red' | 'red' | 'timeout';
export type BadgeProps = { kind: BadgeKind };

const LOOK: Record<BadgeProps['kind'], string> = {
  you: 'bg-table text-line',
  lot: 'border border-ink text-ink',
  yellow: 'bg-card-yellow text-on-ball',
  // a red card with a yellow edge: the text names it, the colours only echo it
  'yellow-red': 'bg-card-red text-line border-l-4 border-card-yellow',
  red: 'bg-card-red text-line',
  timeout: 'bg-rule text-ink',
};

/** A small status mark; always carries a text label, never colour alone. */
export function Badge({ kind }: BadgeProps) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'font-text text-label inline-block rounded-control px-2 py-0.5 font-semibold whitespace-nowrap',
        LOOK[kind],
      )}
    >
      {t(`structure.badge.${kind}`)}
    </span>
  );
}
