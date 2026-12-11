import type { Story } from '../story';
import { SURFACE } from '../surface';
import { OpenMenu } from './open-menu';

/** One inline story: its caption and Open menu, then the story on its surface (a `<div>`, never a `<main>`). */
export function StoryTile({ story }: { story: Story }) {
  return (
    <figure className="m-0 flex min-w-0 flex-[1_1_22rem] flex-col overflow-hidden rounded-card border border-rule bg-line">
      <figcaption className="flex items-center justify-between gap-3 px-3 py-2">
        <span className="min-w-0 break-words text-body font-semibold">{story.title}</span>
        <OpenMenu storyId={story.id} name={story.title} />
      </figcaption>
      <div data-catalog-tile={story.id} className={`min-w-0 flex-1 ${SURFACE[story.surface]}`}>
        {story.render()}
      </div>
    </figure>
  );
}
