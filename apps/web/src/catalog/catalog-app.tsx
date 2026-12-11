import { parseRoute } from './model/parse-route';
import { catalog, findStory } from './registry';
import { CatalogShell } from './shell/catalog-shell';
import { CatalogTree } from './shell/catalog-tree';
import { GroupPage } from './shell/group-page';
import { HomeMap } from './shell/home-map';
import { StoryView } from './story-view';
import { VIEWPORTS } from './viewports';

/**
 * `?story=<id>` shows one story alone (what the sweep loads); `&frame=<viewport>` puts it in a preset frame.
 * `?group=<slug>[#<item>]` is a group page scrolled to the item; anything else is the home map.
 */
export function CatalogApp({ search, hash }: { search: string; hash: string }) {
  const route = parseRoute(search, hash, catalog());

  if (route.kind === 'group') {
    const items = catalog().groups.find((g) => g.def.slug === route.group.slug)?.items ?? [];
    const current = {
      groupSlug: route.group.slug,
      ...(route.itemSlug === undefined ? {} : { itemSlug: route.itemSlug }),
    };
    return (
      <CatalogShell
        catalog={catalog()}
        current={current}
        nav={<CatalogTree catalog={catalog()} current={current} />}
      >
        <GroupPage group={route.group} items={items} />
      </CatalogShell>
    );
  }
  if (route.kind === 'home') {
    return (
      <CatalogShell catalog={catalog()} nav={<CatalogTree catalog={catalog()} />}>
        <HomeMap
          catalog={catalog()}
          {...(route.notFound === undefined ? {} : { notFound: route.notFound })}
        />
      </CatalogShell>
    );
  }

  const story = findStory(route.id);
  if (!story) {
    return (
      <main className="p-6">
        <h1 className="text-xl font-semibold">Unknown story “{route.id}”</h1>
        <a className="inline-flex min-h-12 items-center underline" href="?">
          Back to the catalog
        </a>
      </main>
    );
  }
  const frame = VIEWPORTS.find((v) => v.name === route.frame);
  return <StoryView story={story} frame={frame} />;
}
