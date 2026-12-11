import type { ReactNode } from 'react';
import type { Catalog } from '../model/types';
import { groupHref, LINK } from './links';

export type CatalogShellProps = {
  catalog: Catalog;
  /** The group whose page is shown (none on the home map). */
  current?: { groupSlug: string };
  /** The left column (the tree and search); on phones it sits above the content. */
  nav?: ReactNode;
  children: ReactNode;
};

/** The catalog layout: a header with the way home, the optional left column, and the one `<main>`. */
export function CatalogShell({ catalog, current, nav, children }: CatalogShellProps) {
  const group = catalog.groups.find((g) => g.def.slug === current?.groupSlug)?.def;
  return (
    <div className="min-h-dvh bg-page text-ink">
      <header className="flex flex-wrap items-center gap-x-2 border-b border-rule px-4">
        <a className={`${LINK} font-semibold`} href="?">
          EdgePong catalog
        </a>
        {group && (
          <>
            <span aria-hidden="true">/</span>
            <a className={LINK} href={groupHref(group.slug)} aria-current="page">
              {group.title}
            </a>
          </>
        )}
      </header>
      <div className="lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
        {nav && (
          <nav aria-label="Catalog" className="border-b border-rule lg:border-r lg:border-b-0">
            {nav}
          </nav>
        )}
        <main className={nav ? 'min-w-0 px-4 pb-12' : 'col-span-full min-w-0 px-4 pb-12'}>
          {children}
        </main>
      </div>
    </div>
  );
}
