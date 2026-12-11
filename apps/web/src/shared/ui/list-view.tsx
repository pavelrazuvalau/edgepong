import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { EmptyState } from './empty-state';
import { InlineError } from './inline-error';

export type ListViewProps<T> = {
  /** `null` = loading. */
  items: readonly T[] | null;
  error?: string | null | undefined;
  onRetry?: (() => void) | undefined;
  renderItem: (item: T) => ReactNode;
  empty: { title: string; action?: ReactNode };
  /** Item count above which only the visible rows are rendered. */
  windowAbove?: number;
  /** Fixed row height in px; windowing needs it (rows are clipped to it). */
  rowHeight?: number;
  /** Accessible name of the scrollable region (windowed lists); default "List". */
  label?: string;
};

const OVERSCAN = 5;
/** Height assumed before the scroller is measured (and where layout is unavailable). */
const FALLBACK_VIEWPORT_PX = 600;
const SKELETON_ROWS = 6;

/**
 * Loading, error, empty and loaded states of a vertical list. Above `windowAbove` items only the rows in view
 * (plus a few) are in the DOM; the list keeps its full height so the scrollbar stays right. Rows are placed with
 * React's `style` prop, which writes through the CSSOM (`el.style.x = …`) and so is allowed by the CSP
 * (`style-src 'self'` only blocks inline `style=` attributes in the HTML text). Rows carry aria-setsize and
 * aria-posinset so assistive technology still announces "n of total".
 */
export function ListView<T>({
  items,
  error,
  onRetry,
  renderItem,
  empty,
  windowAbove = 200,
  rowHeight = 56,
  label,
}: ListViewProps<T>) {
  const { t } = useTranslation();
  if (error) return <InlineError message={error} onRetry={onRetry} />;
  if (items === null) {
    return (
      <div role="status" aria-busy="true" aria-label={t('structure.list.loading')}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <div
            key={i}
            aria-hidden="true"
            className="flex items-center gap-3 border-b border-rule px-3"
            style={{ height: rowHeight }}
          >
            <span className="size-8 shrink-0 rounded-full bg-rule" />
            <span className="h-3 flex-1 rounded-control bg-rule" />
          </div>
        ))}
      </div>
    );
  }
  if (items.length === 0) return <EmptyState {...empty} />;
  if (items.length <= windowAbove) {
    return (
      <ul>
        {items.map((item, i) => (
          <li key={i}>{renderItem(item)}</li>
        ))}
      </ul>
    );
  }
  return <Windowed items={items} renderItem={renderItem} rowHeight={rowHeight} label={label} />;
}

function Windowed<T>({
  items,
  renderItem,
  rowHeight,
  label,
}: {
  items: readonly T[];
  renderItem: (item: T) => ReactNode;
  rowHeight: number;
  label: string | undefined;
}) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [viewport, setViewport] = useState(FALLBACK_VIEWPORT_PX);

  // The scroller's height follows the viewport (rotation, resize): measure it again whenever it changes.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight) setViewport(el.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const first = Math.max(0, Math.floor(top / rowHeight) - OVERSCAN);
  const last = Math.min(items.length, Math.ceil((top + viewport) / rowHeight) + OVERSCAN);
  const slice = items.slice(first, last);

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={label ?? t('structure.list.scroll')}
      tabIndex={0}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
      className="h-[70dvh] overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-table"
    >
      <ul className="relative" style={{ height: items.length * rowHeight }}>
        {slice.map((item, i) => (
          <li
            key={first + i}
            aria-setsize={items.length}
            aria-posinset={first + i + 1}
            className="absolute inset-x-0 overflow-hidden"
            style={{ height: rowHeight, transform: `translateY(${(first + i) * rowHeight}px)` }}
          >
            {renderItem(item)}
          </li>
        ))}
      </ul>
    </div>
  );
}
