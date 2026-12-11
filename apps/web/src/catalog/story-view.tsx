import { useEffect, useRef } from 'react';
import type { Story } from './registry';
import type { Viewport } from './viewports';

const SURFACE: Record<Story['surface'], string> = {
  page: 'bg-page text-ink',
  table: 'bg-table-deep text-line',
};

/**
 * One story on its surface. Without a frame it fills the window: the sweep sets the real viewport. With a frame
 * the size is set through the CSSOM (no inline `style=`, which the CSP forbids).
 */
export function StoryView({ story, frame }: { story: Story; frame: Viewport | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.title = `${story.title} · EdgePong catalog`;
    const el = ref.current;
    if (!el || !frame) return;
    el.style.setProperty('width', `${frame.width}px`);
    el.style.setProperty('height', `${frame.height}px`);
  }, [story, frame]);

  const surface = SURFACE[story.surface];
  if (!frame) {
    return (
      <main
        data-catalog-story={story.id}
        data-surface={story.surface}
        className={`min-h-dvh ${surface}`}
      >
        {story.render()}
      </main>
    );
  }
  return (
    <div className="min-h-dvh bg-rule p-4">
      <div ref={ref} className="overflow-auto outline outline-table">
        <main data-catalog-story={story.id} className={`min-h-full ${surface}`}>
          {story.render()}
        </main>
      </div>
    </div>
  );
}
