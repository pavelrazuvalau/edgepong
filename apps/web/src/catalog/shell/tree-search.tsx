import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SearchField } from '../../shared/ui';
import { useSlashFocus } from './use-slash-focus';

export type TreeSearchProps = {
  /** Every change of the query, with "" after clearing. */
  onQuery: (query: string) => void;
  /** Enter in the field: open the first match (the caller decides whether there is one). */
  onEnter: () => void;
};

/** The catalog search box: "/" focuses it, Enter opens the first match, Escape clears it. */
export function TreeSearch({ onQuery, onEnter }: TreeSearchProps) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  // SearchField keeps its own value; clearing it from outside means mounting a fresh one.
  const [generation, setGeneration] = useState(0);

  useLayoutEffect(() => {
    input.current = box.current?.querySelector('input') ?? null;
  });
  useSlashFocus(input);
  useEffect(() => {
    if (generation > 0) input.current?.focus();
  }, [generation]);

  const update = (next: string) => {
    setQuery(next);
    onQuery(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== input.current) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnter();
    } else if (e.key === 'Escape' && query !== '') {
      e.preventDefault();
      update('');
      setGeneration((g) => g + 1);
    }
  };

  return (
    <div ref={box} role="search" onKeyDown={onKeyDown}>
      <SearchField
        key={generation}
        label="Search the catalog"
        placeholder="Search ( / )"
        onQuery={update}
      />
    </div>
  );
}
