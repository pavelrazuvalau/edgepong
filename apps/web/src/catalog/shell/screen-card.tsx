import type { Story } from '../story';
import { OpenMenu } from './open-menu';

/**
 * A screen-level story (its layout follows the real viewport, or it opens an overlay or locks scroll): only its
 * title and Open menu; it is rendered on its own page, never inline.
 */
export function ScreenCard({ story }: { story: Story }) {
  return (
    <div className="flex min-w-0 flex-[1_1_16rem] flex-col justify-between gap-3 rounded-card border border-rule bg-line p-3">
      <p className="min-w-0 break-words text-body font-semibold">{story.title}</p>
      <p className="text-label">Screen: open it alone or in a viewport frame.</p>
      <div>
        <OpenMenu storyId={story.id} name={story.title} />
      </div>
    </div>
  );
}
