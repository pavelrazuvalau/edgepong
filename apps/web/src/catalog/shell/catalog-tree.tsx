import { useMemo, useState } from 'react';
import { searchCatalog } from '../model/search-catalog';
import type { Catalog } from '../model/types';
import { groupHref } from './links';
import { navigate } from './navigate';
import { TreeSearch } from './tree-search';
import { useScrollSpy } from './use-scroll-spy';

export type CatalogTreeProps = {
  catalog: Catalog;
  /** The group page shown (its disclosure starts open) and the item named by the URL hash. */
  current?: { groupSlug: string; itemSlug?: string };
};

const RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-table';

const SUMMARY = `flex min-h-touch cursor-pointer items-center rounded-control px-2 font-display text-title font-semibold ${RING}`;

const ITEM = `flex min-h-touch items-center rounded-control px-3 text-lead break-words hover:bg-rule aria-[current=location]:bg-table aria-[current=location]:font-semibold aria-[current=location]:text-line ${RING}`;

/**
 * The left tree: the search box, then every group as a disclosure (the current one open) with its items as links;
 * the item in view on the current group page is marked `aria-current="location"`. Typing filters the tree.
 */
export function CatalogTree({ catalog, current }: CatalogTreeProps) {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const matches = useMemo(() => new Set(searchCatalog(catalog, query)), [catalog, query]);
  const groups = catalog.groups
    .map(({ def, items }) => ({ def, items: items.filter((item) => matches.has(item)) }))
    .filter((g) => g.items.length > 0);

  const ids = useMemo(
    () =>
      catalog.groups
        .find((g) => g.def.slug === current?.groupSlug)
        ?.items.map((item) => item.slug) ?? [],
    [catalog, current?.groupSlug],
  );
  const spied = useScrollSpy(ids);
  const inView = spied ?? current?.itemSlug;

  const openFirst = () => {
    const first = groups[0]?.items[0];
    if (searching && first) navigate(groupHref(first.group.slug, first.slug));
  };

  return (
    <div className="flex flex-col gap-2 p-3">
      <TreeSearch onQuery={setQuery} onEnter={openFirst} />
      <p role="status" className="px-2 text-body">
        {groups.length === 0 ? 'No items match' : ''}
      </p>
      <ul>
        {groups.map(({ def, items }) => (
          // A new key when a search starts or ends re-applies `open` (the user may have toggled it meanwhile).
          <li key={`${searching ? 'found' : 'all'}-${def.slug}`}>
            <details open={searching || def.slug === current?.groupSlug}>
              <summary className={SUMMARY}>{def.title}</summary>
              <ul className="pb-2 pl-2">
                {items.map((item) => (
                  <li key={item.slug}>
                    <a
                      className={ITEM}
                      href={groupHref(def.slug, item.slug)}
                      {...(def.slug === current?.groupSlug && item.slug === inView
                        ? { 'aria-current': 'location' as const }
                        : {})}
                    >
                      {item.title}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
