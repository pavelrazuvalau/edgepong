import type { ReactNode } from 'react';

/** Fills the story's height, so a screen's actions sit at its bottom and taller content grows the page. */
export const Screen = ({
  children,
  ...data
}: {
  children: ReactNode;
  [data: `data-${string}`]: string;
}) => (
  <div className="grid min-h-dvh" {...data}>
    {children}
  </div>
);
