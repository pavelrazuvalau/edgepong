import type { Story } from './story';

/** The classes of a story's surface: the page, or the table blue. */
export const SURFACE: Record<Story['surface'], string> = {
  page: 'bg-page text-ink',
  table: 'bg-table-deep text-line',
};
