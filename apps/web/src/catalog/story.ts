import type { ReactNode } from 'react';

/**
 * One catalog entry: a component in one state. `id` is `<group>/<name>` (kebab-case), stable, and names the
 * snapshot files (`<id>--<viewport>.png`). `surface` is the background the story is shown on.
 * Ids named `<group>/focus-*` get one Tab press before the snapshot; the story must have a deterministic first tab stop.
 */
export type Story = {
  id: string;
  title: string;
  /** Removed in the catalog-navigation plan's Task 2, once files are grouped by folder. */
  group?: string;
  surface: 'page' | 'table';
  /** `'screen'` stories open overlays or lock scroll and are shown only on their own page. Default `'inline'`. */
  layout?: 'inline' | 'screen';
  render: () => ReactNode;
};
