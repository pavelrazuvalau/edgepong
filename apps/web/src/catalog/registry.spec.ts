import { describe, expect, it } from 'vitest';
import * as ui from '../shared/ui';
import { searchCatalog } from './model/search-catalog';
import { catalog } from './registry';

/** `ListRow` → `List row`: how the owner types a component's name into the catalog search. */
const spoken = (name: string): string => {
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const COMPONENTS = Object.keys(ui)
  .filter((name) => /^[A-Z]/.test(name))
  .map(spoken);

describe('the catalog registry', () => {
  it.each(COMPONENTS)('finds the shared/ui component "%s" by name', (name) => {
    expect(searchCatalog(catalog(), name).map((item) => item.slug)).not.toEqual([]);
  });
});
