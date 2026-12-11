import type { ReactNode } from 'react';

/**
 * One catalog entry: a component in one state. `id` is `<prefix>/<name>` (kebab-case; the prefix names the component,
 * not the catalog group, which is the story file's folder), stable, and names the snapshot files
 * (`<id>--<viewport>.png`). `surface` is the background the story is shown on.
 * Ids named `<prefix>/focus-*` get one Tab press before the snapshot; the story must have a deterministic first tab stop.
 */
export type Story = {
  id: string;
  title: string;
  surface: 'page' | 'table';
  /** `'screen'` stories open overlays or lock scroll and are shown only on their own page. Default `'inline'`. */
  layout?: 'inline' | 'screen';
  render: () => ReactNode;
};
