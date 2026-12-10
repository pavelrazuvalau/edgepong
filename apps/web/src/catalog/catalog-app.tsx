import { CatalogIndex } from './catalog-index';
import { findStory } from './registry';
import { StoryView } from './story-view';
import { VIEWPORTS } from './viewports';

/** `?story=<id>` shows one story alone (what the sweep loads); `&frame=<viewport>` puts it in a preset frame. */
export function CatalogApp({ search }: { search: string }) {
  const params = new URLSearchParams(search);
  const id = params.get('story');
  if (id === null) return <CatalogIndex />;

  const story = findStory(id);
  if (!story) {
    return (
      <main className="p-6">
        <h1 className="text-xl font-semibold">Unknown story “{id}”</h1>
        <a className="inline-flex min-h-12 items-center underline" href="?">
          Back to the catalog
        </a>
      </main>
    );
  }
  const frame = VIEWPORTS.find((v) => v.name === params.get('frame'));
  return <StoryView story={story} frame={frame} />;
}
