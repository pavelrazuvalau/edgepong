/** Catalog URLs: `?story=<id>[&frame=<viewport>]`, `?group=<slug>[#<item>]`. */
export const storyHref = (id: string, frame?: string): string =>
  `?story=${encodeURIComponent(id)}${frame ? `&frame=${frame}` : ''}`;

export const groupHref = (group: string, item?: string): string =>
  `?group=${group}${item ? `#${item}` : ''}`;

/** A link on the page surface: a 48 px target with a visible focus ring. */
export const LINK =
  'inline-flex min-h-touch items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-table';
