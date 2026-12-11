import { buildCatalog } from './model/build-catalog';
import { GROUPS } from './model/groups';
import type { Catalog, CatalogItem, Story } from './model/types';

export type { Story } from './story';

declare global {
  interface Window {
    /**
     * Read by the Playwright suite (e2e/catalog): every story id, and the summary's lengths with motion
     * (`storyMs[games]` for a match with a winner; `saveToEloMs` from Confirm to the Elo block; `eloMs` from the
     * Elo block to the final actions).
     */
    __CATALOG__?: {
      ids: string[];
      summary: { storyMs: number[]; saveToEloMs: number; eloMs: number };
    };
  }
}

// Every `stories/<group>/<item>.stories.tsx` exports `item`; the folder names the group, the file the item.
const CATALOG = buildCatalog(
  import.meta.glob<{ item: CatalogItem }>('./stories/*/*.stories.tsx', { eager: true }),
  GROUPS,
);
const BY_ID = new Map(CATALOG.stories.map((story) => [story.id, story]));

export function catalog(): Catalog {
  return CATALOG;
}

export function allStories(): readonly Story[] {
  return CATALOG.stories;
}

export function findStory(id: string): Story | undefined {
  return BY_ID.get(id);
}
