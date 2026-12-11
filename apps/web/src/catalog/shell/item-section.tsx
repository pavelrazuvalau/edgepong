import { useId } from 'react';
import type { ResolvedItem } from '../model/types';
import { ScreenCard } from './screen-card';
import { StoryTile } from './story-tile';

/** One item of a group page: an anchor (`id` = item slug), its heading and description, then all its states. */
export function ItemSection({ item }: { item: ResolvedItem }) {
  const headingId = useId();
  return (
    <section id={item.slug} aria-labelledby={headingId} className="scroll-mt-4 py-6">
      <h2
        id={headingId}
        tabIndex={-1}
        className="font-display text-heading font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-table"
      >
        {item.title}
      </h2>
      {item.description && <p className="mt-1 max-w-prose text-body">{item.description}</p>}
      <div className="mt-4 flex flex-wrap gap-4">
        {item.stories.map((story) =>
          story.layout === 'screen' ? (
            <ScreenCard key={story.id} story={story} />
          ) : (
            <StoryTile key={story.id} story={story} />
          ),
        )}
      </div>
    </section>
  );
}
