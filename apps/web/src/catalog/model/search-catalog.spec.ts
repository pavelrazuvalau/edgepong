import { describe, expect, it } from 'vitest';
import { buildCatalog } from './build-catalog';
import { searchCatalog } from './search-catalog';
import { GROUPS } from './groups';
import type { Story } from './types';

const story = (id: string, title = id): Story => ({
  id,
  title,
  surface: 'page',
  render: () => null,
});
const catalog = buildCatalog(
  {
    './stories/controls/stepper.stories.tsx': {
      item: {
        title: 'Number input',
        keywords: ['Stepper', 'Анна'],
        stories: [story('controls/num', 'Plain')],
      },
    },
    './stories/table/board.stories.tsx': {
      item: { title: 'Board', stories: [story('table/board-dark', 'Dark board')] },
    },
  },
  GROUPS,
);

describe('searchCatalog', () => {
  it('matches trimmed, case-insensitively, on keywords', () => {
    expect(searchCatalog(catalog, '  STEPPER ').map((i) => i.slug)).toEqual(['stepper']);
  });
  it('matches a Cyrillic keyword', () => {
    expect(searchCatalog(catalog, 'Анна').map((i) => i.slug)).toEqual(['stepper']);
  });
  it('matches group title, story id and story title', () => {
    expect(searchCatalog(catalog, 'controls').map((i) => i.slug)).toEqual(['stepper']);
    expect(searchCatalog(catalog, 'board-dark').map((i) => i.slug)).toEqual(['board']);
    expect(searchCatalog(catalog, 'dark board').map((i) => i.slug)).toEqual(['board']);
  });
  it('returns nothing when nothing matches', () => {
    expect(searchCatalog(catalog, 'zzz')).toEqual([]);
  });
  it('returns every item in catalog order for an empty query', () => {
    expect(searchCatalog(catalog, '').map((i) => i.slug)).toEqual(['stepper', 'board']);
    expect(searchCatalog(catalog, '   ')).toHaveLength(2);
  });
});
