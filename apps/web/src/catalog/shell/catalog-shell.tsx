import type { MouseEvent, ReactNode } from 'react';
import type { Catalog } from '../model/types';
import { groupHref, LINK } from './links';

const MENU = 'min-[820px]:details-content:[content-visibility:visible]';

const MENU_TOGGLE =
  'flex min-h-touch cursor-pointer items-center px-4 font-semibold focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-table min-[820px]:hidden';

function closeOnLink(e: MouseEvent<HTMLDetailsElement>): void {
  if (e.target instanceof Element && e.target.closest('a')) e.currentTarget.open = false;
}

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
      <div className="min-[820px]:grid min-[820px]:grid-cols-[16rem_minmax(0,1fr)] min-[820px]:items-start">
        {nav && (
          <nav
            aria-label="Catalog"
            className="border-b border-rule min-[820px]:sticky min-[820px]:top-0 min-[820px]:max-h-dvh min-[820px]:overflow-y-auto min-[820px]:border-r min-[820px]:border-b-0"
          >
            {/* Below 820 px the tree folds into "Menu" above the content; from 820 px it is always shown and the
                toggle is hidden. A link chosen in the menu folds it again. */}
            <details className={MENU} onClick={closeOnLink}>
              <summary className={MENU_TOGGLE}>Menu</summary>
              {nav}
            </details>
          </nav>
        )}
        <main className={nav ? 'min-w-0 px-4 pb-12' : 'col-span-full min-w-0 px-4 pb-12'}>
          {children}
        </main>
      </div>
    </div>
  );
}
