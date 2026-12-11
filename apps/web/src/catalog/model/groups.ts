import type { GroupDef } from './types';

/** Catalog groups in navigation order; a story file lives in `stories/<slug>/`. */
export const GROUPS: readonly GroupDef[] = [
  { slug: 'foundations', title: 'Foundations' },
  { slug: 'controls', title: 'Controls' },
  { slug: 'structure', title: 'Structure' },
  { slug: 'overlays', title: 'Overlays' },
  { slug: 'table', title: 'Table' },
  { slug: 'screens', title: 'Screens' },
  { slug: 'flows', title: 'Flows' },
];
