import type { Story } from '../story';

export type { Story } from '../story';

/** What every `*.stories.tsx` exports as `export const item`. */
export type CatalogItem = {
  title: string;
  description?: string;
  keywords?: readonly string[];
  order?: number;
  stories: readonly Story[];
};

export type GroupDef = { slug: string; title: string };

export type ResolvedItem = CatalogItem & { slug: string; group: GroupDef };

export type Catalog = {
  groups: readonly { def: GroupDef; items: readonly ResolvedItem[] }[];
  stories: readonly Story[];
};

export type Route =
  | { kind: 'home'; notFound?: string }
  | { kind: 'group'; group: GroupDef; itemSlug?: string }
  | { kind: 'story'; id: string; frame?: string };
