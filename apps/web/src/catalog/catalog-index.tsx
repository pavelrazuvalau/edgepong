import { allStories, type Story } from './registry';
import { VIEWPORTS } from './viewports';

const storyHref = (id: string, frame?: string) =>
  `?story=${encodeURIComponent(id)}${frame ? `&frame=${frame}` : ''}`;

const link = 'inline-flex min-h-12 min-w-12 items-center justify-center px-2 underline';

function groupsOf(stories: readonly Story[]): Map<string, Story[]> {
  const groups = new Map<string, Story[]>();
  for (const story of stories) {
    const group = story.group ?? story.id.split('/')[0] ?? '';
    groups.set(group, [...(groups.get(group) ?? []), story]);
  }
  return groups;
}

export function CatalogIndex() {
  const stories = allStories();
  return (
    <main className="mx-auto max-w-3xl p-4 text-ink">
      <h1 className="text-2xl font-semibold">EdgePong catalog</h1>
      <p className="mt-2">
        {stories.length} stories. Open one alone, or in a viewport preset frame (layouts that switch
        on the viewport, not on their container, need the real viewport size).
      </p>
      {[...groupsOf(stories)].map(([group, list]) => (
        <section key={group} className="mt-6">
          <h2 className="text-xl font-semibold">{group}</h2>
          <ul>
            {list.map((story) => (
              <li
                key={story.id}
                className="flex flex-wrap items-center gap-x-2 border-b border-rule"
              >
                <a className={`${link} font-semibold`} href={storyHref(story.id)}>
                  {story.title}
                </a>
                <span className="text-ink">{story.id}</span>
                {VIEWPORTS.map((v) => (
                  <a
                    key={v.name}
                    className={link}
                    href={storyHref(story.id, v.name)}
                    aria-label={`${story.title} in the ${v.name} frame (${v.width} by ${v.height})`}
                  >
                    {v.name}
                  </a>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
