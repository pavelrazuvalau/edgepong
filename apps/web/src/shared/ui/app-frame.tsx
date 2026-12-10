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
 * Chooses the navigation by the width of its own container (CSS container query, 820 px), never by script or
 * device type (spec §4.5): a bottom tab bar below, a side rail from 820 px. Content is capped at 720 px.
 * The caller provides the page's `<main>` landmark.
 */
export function AppFrame({ tabs, current, onSelect, topBar, children }: AppFrameProps) {
  const [a, b, c, d] = tabs;
  if (!a || !b || !c || !d) throw new Error(`AppFrame needs at least ${TAB_BAR_SIZE} tabs`);
  const bar = [a, b, c, d] as const;
  return (
    <div className="@container">
      <div className="flex min-h-dvh flex-col @min-[820px]:flex-row">
        <SideRail
          items={tabs}
          current={current}
          onSelect={onSelect}
          className="hidden @min-[820px]:flex"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          {topBar}
          <div className="mx-auto w-full max-w-[720px] min-w-0 flex-1">{children}</div>
          <TabBar
            items={bar}
            current={current}
            onSelect={onSelect}
            className="sticky bottom-0 @min-[820px]:hidden"
          />
        </div>
      </div>
    </div>
  );
}
