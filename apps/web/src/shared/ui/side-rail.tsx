import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';
import { FOCUS_RING } from './surface';
import type { Tab } from './tab';

export type SideRailProps = {
  items: readonly Tab[];
  current: string;
  onSelect: (id: string) => void;
  className?: string;
};

/** Side navigation on tablets and desktops. */
export function SideRail({ items, current, onSelect, className }: SideRailProps) {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('structure.nav.main')}
      className={cn('w-56 shrink-0 flex-col gap-1 border-r border-rule p-2', className ?? 'flex')}
    >
      {items.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-current={tab.id === current ? 'page' : undefined}
          onClick={() => onSelect(tab.id)}
          className={cn(
            'font-text text-lead flex min-h-touch min-w-0 cursor-pointer items-center gap-3 rounded-control px-3 text-left',
            tab.id === current ? 'bg-table font-semibold text-line' : 'text-ink',
            FOCUS_RING.page,
          )}
        >
          <span aria-hidden="true" className="shrink-0">
            {tab.icon}
          </span>
          <span className="min-w-0 truncate">{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
