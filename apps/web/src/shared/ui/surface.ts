/** `page` = the light page, `table` = the dark table-deep surface. Every control is AA on both. */
export type Surface = 'page' | 'table';

/** Keyboard focus ring: table blue on the page, ball orange on the table (both >= 3:1 on their surface). */
export const FOCUS_RING: Record<Surface, string> = {
  page: 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-table',
  table: 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball',
};

/** Text and outline colour of a control that sits on the surface. */
export const INK: Record<Surface, string> = {
  page: 'text-ink border-ink',
  table: 'text-line border-line',
};

/** Only the text colour of INK, for controls whose outline is drawn elsewhere. */
export const INK_TEXT: Record<Surface, string> = {
  page: 'text-ink',
  table: 'text-line',
};

/**
 * The same ring drawn inside the element (negative offset), for controls whose container clips an outside ring
 * (overflow-hidden court, list rows, bars). Never combine `FOCUS_RING` with a separate `-outline-offset-*`
 * class: tailwind-merge keeps whichever comes last and the order is easy to get wrong.
 */
export const FOCUS_RING_INSET: Record<Surface, string> = {
  page: 'focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-table',
  table: 'focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ball',
};
