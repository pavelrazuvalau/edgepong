import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';
import { FOCUS_RING } from './surface';
import type { Tab } from './tab';

export type TabBarProps = {
  /** Exactly four destinations. */
  items: readonly [Tab, Tab, Tab, Tab];
  current: string;
  onSelect: (id: string) => void;
  className?: string;
};

/** Bottom navigation on phones. */
export function TabBar({ items, current, onSelect, className }: TabBarProps) {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('structure.nav.main')}
      className={cn('flex border-t border-rule bg-page', className)}
    >
      {items.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-current={tab.id === current ? 'page' : undefined}
          onClick={() => onSelect(tab.id)}
          className={cn(
            'font-text text-label text-ink flex min-h-touch min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1 short:flex-row short:gap-2 short:py-0 short:justify-center focus-visible:-outline-offset-4',
            tab.id === current ? 'font-semibold' : 'font-normal',
            FOCUS_RING.page,
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'flex h-6 w-12 shrink-0 items-center justify-center rounded-full',
              tab.id === current && 'bg-table text-line',
            )}
          >
            {tab.icon}
          </span>
          <span className="max-w-full truncate">{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
