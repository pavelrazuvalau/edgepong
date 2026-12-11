import { catalog } from './registry';
import { VIEWPORTS } from './viewports';

const storyHref = (id: string, frame?: string) =>
  `?story=${encodeURIComponent(id)}${frame ? `&frame=${frame}` : ''}`;

const link = 'inline-flex min-h-12 min-w-12 items-center justify-center px-2 underline';

export function CatalogIndex() {
  const { groups, stories } = catalog();
  return (
    <main className="mx-auto max-w-3xl p-4 text-ink">
      <h1 className="text-2xl font-semibold">EdgePong catalog</h1>
      <p className="mt-2">
        {stories.length} stories. Open one alone, or in a viewport preset frame (layouts that switch
        on the viewport, not on their container, need the real viewport size).
      </p>
      {groups.map(({ def, items }) => (
        <section key={def.slug} className="mt-6">
          <h2 className="text-xl font-semibold">{def.title}</h2>
          {items.map((item) => (
            <section key={item.slug} className="mt-3">
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <ul>
                {item.stories.map((story) => (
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
        </section>
      ))}
    </main>
  );
}
