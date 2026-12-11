import type { Catalog, ResolvedItem } from './types';

/** Case-insensitive substring match over item/group titles, keywords, story ids and story titles. */
export function searchCatalog(catalog: Catalog, query: string): ResolvedItem[] {
  const q = query.trim().toLowerCase();
  const items = catalog.groups.flatMap((g) => g.items);
  if (q === '') return items;
  return items.filter((item) =>
    [
      item.title,
      item.group.title,
      ...(item.keywords ?? []),
      ...item.stories.flatMap((s) => [s.id, s.title]),
    ].some((text) => text.toLowerCase().includes(q)),
  );
}
