import { useEffect, useRef } from 'react';
import type { Story } from './registry';
import type { Viewport } from './viewports';

const SURFACE: Record<Story['surface'], string> = {
  page: 'bg-white text-slate-900',
  table: 'bg-blue-900 text-white',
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
      <main data-catalog-story={story.id} className={`min-h-dvh ${surface}`}>
        {story.render()}
      </main>
    );
  }
  return (
    <div className="min-h-dvh bg-slate-200 p-4">
      <div ref={ref} className="overflow-auto outline outline-slate-500">
        <main data-catalog-story={story.id} className={`min-h-full ${surface}`}>
          {story.render()}
        </main>
      </div>
    </div>
  );
}
