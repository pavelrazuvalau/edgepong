import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';
import { SearchField } from './search-field';
import { FOCUS_RING } from './surface';

type League = { id: string; label: string };

export type TopBarProps = {
  title: string;
  switcher?: {
    items: readonly League[];
    currentId: string;
    onSelect: (id: string) => void;
  };
  actions?: ReactNode;
};

const SEARCH_ABOVE = 8;
const NAME_BOX = 'font-text text-body max-w-[45%] min-w-0 truncate';

/**
 * The dark bar over every screen: title, optional league switcher, actions. The switcher is a native
 * popover (`popover="auto"`: light dismiss, Escape, top layer) opened by a `popovertarget` button; no script
 * positions or styles anything, so it is CSP-safe. One league shows its name only: no arrow, no menu.
 */
export function TopBar({ title, switcher, actions }: TopBarProps) {
  return (
    <header className="font-display flex min-h-14 items-center gap-2 bg-table-deep px-3 text-line">
      <h1 title={title} className="text-title min-w-0 flex-1 truncate font-bold">
        {title}
      </h1>
      {switcher ? <LeagueSwitcher {...switcher} /> : null}
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </header>
  );
}

function LeagueSwitcher({ items, currentId, onSelect }: NonNullable<TopBarProps['switcher']>) {
  const popoverId = useId();
  const name = items.find((l) => l.id === currentId)?.label ?? '';
  if (items.length <= 1) {
    return (
      <span title={name} className={cn(NAME_BOX, 'shrink-0')}>
        {name}
      </span>
    );
  }
  return (
    <>
      <SwitcherButton popoverId={popoverId} name={name} />
      <LeagueMenu popoverId={popoverId} items={items} currentId={currentId} onSelect={onSelect} />
    </>
  );
}

function SwitcherButton({ popoverId, name }: { popoverId: string; name: string }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      popoverTarget={popoverId}
      aria-label={`${t('structure.nav.switchLeague')}: ${name}`}
      className={cn(
        NAME_BOX,
        'inline-flex min-h-touch shrink-0 cursor-pointer items-center gap-1 rounded-control',
        FOCUS_RING.table,
      )}
    >
      <span className="min-w-0 truncate">{name}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-4 shrink-0 fill-none stroke-current stroke-2"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}

function LeagueMenu({
  popoverId,
  items,
  currentId,
  onSelect,
}: NonNullable<TopBarProps['switcher']> & { popoverId: string }) {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = needle ? items.filter((l) => l.label.toLowerCase().includes(needle)) : items;

  const choose = (id: string) => {
    onSelect(id);
    if (typeof menuRef.current?.hidePopover === 'function') menuRef.current.hidePopover();
  };

  const move = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLElement>('li button') ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    buttons[at + step]?.focus();
    event.preventDefault();
  };

  return (
    <div
      ref={menuRef}
      id={popoverId}
      popover="auto"
      role="group"
      aria-label={t('structure.nav.league')}
      onKeyDown={move}
      onToggle={(e) => {
        if (e.newState === 'closed') setQuery('');
      }}
      className="font-text fixed inset-auto top-14 right-2 left-2 m-0 hidden max-h-[70dvh] w-auto max-w-sm flex-col gap-2 overflow-y-auto rounded-card bg-line p-2 text-ink backdrop:bg-transparent sm:left-auto sm:w-80 [&:popover-open]:flex"
    >
      {items.length > SEARCH_ABOVE ? (
        <SearchField
          label={t('structure.nav.searchLeagues')}
          placeholder={t('structure.nav.searchLeagues')}
          onQuery={setQuery}
        />
      ) : null}
      <LeagueItems shown={shown} currentId={currentId} choose={choose} />
    </div>
  );
}

function LeagueItems({
  shown,
  currentId,
  choose,
}: {
  shown: readonly League[];
  currentId: string;
  choose: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (shown.length === 0)
    return <p className="text-body px-2 py-3">{t('structure.nav.noLeagues')}</p>;
  return (
    <ul className="flex flex-col">
      {shown.map((league) => (
        <li key={league.id}>
          <button
            type="button"
            title={league.label}
            aria-label={league.label}
            aria-current={league.id === currentId ? 'true' : undefined}
            onClick={() => choose(league.id)}
            className={cn(
              'text-lead flex min-h-touch w-full min-w-0 cursor-pointer items-center rounded-control px-3 text-left focus-visible:-outline-offset-4',
              league.id === currentId ? 'bg-table font-semibold text-line' : 'text-ink',
              FOCUS_RING.page,
            )}
          >
            <span className="min-w-0 truncate">{league.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
