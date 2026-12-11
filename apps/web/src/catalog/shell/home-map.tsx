import { useEffect } from 'react';
import { Banner } from '../../shared/ui';
import type { Catalog } from '../model/types';
import { VIEWPORTS } from '../viewports';
import { groupHref, LINK } from './links';

const states = (n: number) => (n === 1 ? '1 state' : `${n} states`);

/** The home page: every group with its items (and their state counts), and the viewport presets. */
export function HomeMap({ catalog, notFound }: { catalog: Catalog; notFound?: string }) {
  useEffect(() => {
    document.title = 'EdgePong catalog';
  }, []);
  return (
    <div className="mx-auto max-w-5xl">
      {notFound !== undefined && (
        <div className="mt-4">
          <Banner>Nothing called “{notFound}” in the catalog</Banner>
        </div>
      )}
      <h1 className="mt-6 font-display text-display font-semibold">EdgePong catalog</h1>
      <p className="mt-2 max-w-prose text-body">
        {catalog.stories.length} states in {catalog.groups.length} groups. Choose an item to see all
        its states on its group page.
      </p>
      <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {catalog.groups.map(({ def, items }) => (
          <section key={def.slug} aria-labelledby={`home-${def.slug}`}>
            <h2 id={`home-${def.slug}`} className="font-display text-title font-semibold">
              <a className={LINK} href={groupHref(def.slug)}>
                {def.title}
              </a>
            </h2>
            <ul>
              {items.map((item) => (
                <li key={item.slug} className="flex items-center justify-between gap-3">
                  <a
                    className={`${LINK} min-w-0 break-words`}
                    href={groupHref(def.slug, item.slug)}
                  >
                    {item.title}
                  </a>
                  <span className="shrink-0 text-label">{states(item.stories.length)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section aria-labelledby="home-viewports" className="mt-8">
        <h2 id="home-viewports" className="font-display text-title font-semibold">
          Viewport presets
        </h2>
        <p className="mt-1 max-w-prose text-body">
          Every state opens alone or in one of these frames (from its Open menu); layouts that
          switch on the viewport need the real size.
        </p>
        <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-body">
          {VIEWPORTS.map((v) => (
            <li key={v.name}>
              <span className="font-semibold">{v.name}</span> {v.width} × {v.height}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
