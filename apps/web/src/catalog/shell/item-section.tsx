import { useId } from 'react';
import type { ResolvedItem } from '../model/types';
import { ScreenCard } from './screen-card';
import { StoryTile } from './story-tile';

/**
 * One item of a group page: an anchor (`id` = item slug), its heading and description, then all its states.
 * `headingHidden` keeps the heading for screen readers only, where it would repeat the group title just above.
 */
export function ItemSection({
  item,
  headingHidden,
}: {
  item: ResolvedItem;
  headingHidden?: boolean;
}) {
  const headingId = useId();
  return (
    <section id={item.slug} aria-labelledby={headingId} className="scroll-mt-4 py-6">
      <h2
        id={headingId}
        tabIndex={-1}
        className={
          headingHidden
            ? 'sr-only'
            : 'font-display text-heading font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-table'
        }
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
