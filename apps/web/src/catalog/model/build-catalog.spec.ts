import { describe, expect, it } from 'vitest';
import { buildCatalog } from './build-catalog';
import { GROUPS } from './groups';
import type { CatalogItem, Story } from './types';

const story = (id: string): Story => ({ id, title: id, surface: 'page', render: () => null });
const item = (
  title: string,
  ids: string[],
  extra: Partial<CatalogItem> = {},
): { item: CatalogItem } => ({
  item: { title, stories: ids.map(story), ...extra },
});

describe('buildCatalog', () => {
  it('orders groups by GROUPS and items by order then title', () => {
    const catalog = buildCatalog(
      {
        './stories/table/b.stories.tsx': item('Bravo', ['table/b']),
        './stories/controls/z.stories.tsx': item('Zulu', ['controls/z']),
        './stories/controls/a.stories.tsx': item('Alpha', ['controls/a']),
        './stories/controls/o.stories.tsx': item('Ordered', ['controls/o'], { order: 1 }),
      },
      GROUPS,
    );
    expect(catalog.groups.map((g) => g.def.slug)).toEqual(['controls', 'table']);
    expect(catalog.groups[0]?.items.map((i) => i.slug)).toEqual(['o', 'a', 'z']);
    expect(catalog.groups[0]?.items[0]?.group.slug).toBe('controls');
  });

  it('lists every story once in catalog order', () => {
    const catalog = buildCatalog(
      {
        './stories/table/b.stories.tsx': item('Bravo', ['table/b', 'table/b-two']),
        './stories/controls/a.stories.tsx': item('Alpha', ['controls/a']),
      },
      GROUPS,
    );
    expect(catalog.stories.map((s) => s.id)).toEqual(['controls/a', 'table/b', 'table/b-two']);
  });

  it('rejects an unknown group folder', () => {
    expect(() => buildCatalog({ './stories/x/a.stories.tsx': item('A', ['x/a']) }, GROUPS)).toThrow(
      'catalog: "./stories/x/a.stories.tsx" is not in a known group',
    );
  });

  it('rejects a nested path', () => {
    expect(() =>
      buildCatalog({ './stories/controls/a/b.stories.tsx': item('A', ['controls/a']) }, GROUPS),
    ).toThrow('catalog: "./stories/controls/a/b.stories.tsx" is not in a known group');
  });

  it('rejects a duplicate story id', () => {
    expect(() =>
      buildCatalog(
        {
          './stories/controls/a.stories.tsx': item('A', ['controls/page']),
          './stories/controls/b.stories.tsx': item('B', ['controls/page']),
        },
        GROUPS,
      ),
    ).toThrow('catalog: duplicate story id "controls/page"');
  });

  it('rejects a malformed story id', () => {
    expect(() =>
      buildCatalog({ './stories/controls/a.stories.tsx': item('A', ['Bad Id']) }, GROUPS),
    ).toThrow('catalog: story id "Bad Id" is not <group>/<name>');
  });
});
