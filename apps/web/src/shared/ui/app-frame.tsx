import type { ReactNode } from 'react';
import { SideRail } from './side-rail';
import { TabBar } from './tab-bar';
import type { Tab } from './tab';

export type AppFrameProps = {
  /** All destinations; the tab bar shows the first four, the side rail all. */
  tabs: readonly Tab[];
  current: string;
  onSelect: (id: string) => void;
  topBar: ReactNode;
  children: ReactNode;
};

const TAB_BAR_SIZE = 4;

/**
 * Chooses the navigation by viewport size with a CSS media query (never script or device type, spec §4.5): a bottom
 * tab bar, or the side rail from 820 px wide AND 500 px tall (so a phone in landscape keeps compact tabs).
 * Content is capped at 720 px and scrolls
 * inside the frame, so the tab bar never covers it.
 * The caller provides the page's `<main>` landmark.
 */
export function AppFrame({ tabs, current, onSelect, topBar, children }: AppFrameProps) {
  const [a, b, c, d] = tabs;
  if (!a || !b || !c || !d) throw new Error(`AppFrame needs at least ${TAB_BAR_SIZE} tabs`);
  const bar = [a, b, c, d] as const;
  return (
    <div>
      <div className="flex h-dvh flex-col rail:flex-row">
        <SideRail items={tabs} current={current} onSelect={onSelect} className="hidden rail:flex" />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {topBar}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[720px] min-w-0">{children}</div>
          </div>
          <TabBar items={bar} current={current} onSelect={onSelect} className="rail:hidden" />
        </div>
      </div>
    </div>
  );
}
