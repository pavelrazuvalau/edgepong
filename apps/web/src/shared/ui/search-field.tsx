import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK_TEXT, type Surface } from './surface';
import { FIELD_BOX } from './text-field';

export type SearchFieldProps = {
  autoFocus?: boolean;
  /** Called on every change, with "" after clearing; debounce on the caller's side. */
  onQuery: (query: string) => void;
  /** Overrides the default "Search" accessible name. */
  label?: string;
  /** Visible hint inside the empty field. */
  placeholder?: string;
  surface?: Surface;
};

export function SearchField({
  autoFocus,
  onQuery,
  label,
  placeholder,
  surface = 'page',
}: SearchFieldProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const update = (next: string) => {
    setQuery(next);
    onQuery(next);
  };

  return (
    <div className={cn('font-text relative w-full min-w-0', INK_TEXT[surface])}>
      <input
        ref={inputRef}
        type="search"
        autoFocus={autoFocus}
        value={query}
        placeholder={placeholder}
        aria-label={label ?? t('controls.search.label')}
        onChange={(e) => update(e.target.value)}
        className={cn(
          'text-lead min-h-touch w-full min-w-0 rounded-control border-2 py-2 pr-14 pl-3 [&::-webkit-search-cancel-button]:hidden placeholder:text-current',
          FIELD_BOX[surface],
          FOCUS_RING[surface],
        )}
      />
      {query ? (
        <button
          type="button"
          aria-label={t('controls.search.clear')}
          onClick={() => {
            update('');
            inputRef.current?.focus();
          }}
          className={cn(
            'absolute top-0 right-0 inline-flex size-touch cursor-pointer items-center justify-center rounded-control',
            FOCUS_RING[surface],
          )}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5 fill-none stroke-current stroke-2"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
