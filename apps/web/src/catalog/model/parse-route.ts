import type { Catalog, Route } from './types';

/** `?story=<id>[&frame=<viewport>]`, `?group=<slug>[#<item>]`, anything else is home. */
export function parseRoute(search: string, hash: string, catalog: Catalog): Route {
  const params = new URLSearchParams(search);
  const story = params.get('story');
  if (story) {
    const frame = params.get('frame');
    return frame ? { kind: 'story', id: story, frame } : { kind: 'story', id: story };
  }
  const slug = params.get('group');
  if (!slug) return { kind: 'home' };
  const entry = catalog.groups.find((g) => g.def.slug === slug);
  if (!entry) return { kind: 'home', notFound: slug };
  const itemSlug = hash.replace(/^#/, '');
  if (itemSlug === '') return { kind: 'group', group: entry.def };
  if (!entry.items.some((i) => i.slug === itemSlug))
    return { kind: 'home', notFound: `${slug}#${itemSlug}` };
  return { kind: 'group', group: entry.def, itemSlug };
}
