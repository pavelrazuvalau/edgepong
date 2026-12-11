import type { Catalog, CatalogItem, GroupDef, ResolvedItem, Story } from './types';

const PATH = /^\.\/stories\/([^/]+)\/([^/]+)\.stories\.tsx$/;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

function byOrderThenTitle(a: ResolvedItem, b: ResolvedItem): number {
  const ao = a.order ?? Number.POSITIVE_INFINITY;
  const bo = b.order ?? Number.POSITIVE_INFINITY;
  if (ao !== bo) return ao < bo ? -1 : 1;
  return a.title.localeCompare(b.title);
}

/** Builds the catalog from `import.meta.glob` modules keyed `./stories/<group>/<item>.stories.tsx`. */
export function buildCatalog(
  modules: Record<string, { item: CatalogItem }>,
  groups: readonly GroupDef[],
): Catalog {
  const bySlug = new Map<string, ResolvedItem[]>();
  for (const [path, mod] of Object.entries(modules)) {
    const match = PATH.exec(path);
    const group = groups.find((g) => g.slug === match?.[1]);
    if (!match || !group) throw new Error(`catalog: "${path}" is not in a known group`);
    const list = bySlug.get(group.slug) ?? [];
    list.push({ ...mod.item, slug: match[2] as string, group });
    bySlug.set(group.slug, list);
  }

  const seen = new Set<string>();
  const stories: Story[] = [];
  const built = groups
    .map((def) => ({ def, items: [...(bySlug.get(def.slug) ?? [])].sort(byOrderThenTitle) }))
    .filter((g) => g.items.length > 0);
  for (const g of built) {
    for (const item of g.items) {
      for (const story of item.stories) {
        if (!ID.test(story.id))
          throw new Error(`catalog: story id "${story.id}" is not <group>/<name>`);
        if (seen.has(story.id)) throw new Error(`catalog: duplicate story id "${story.id}"`);
        seen.add(story.id);
        stories.push(story);
      }
    }
  }
  return { groups: built, stories };
}
