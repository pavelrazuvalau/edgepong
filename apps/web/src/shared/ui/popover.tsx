import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

export type PopoverProps = {
  /** The id of the element that opens the popover; it gets `popovertarget` pointing here. */
  anchorId: string;
  /** The accessible name of the popover. */
  label: string;
  children: ReactNode;
};

const GAP = 8;
const EDGE = 8;

/**
 * A native popover (`popover="auto"`: top layer, light dismiss, Escape, focus back to the opener) opened by the
 * anchor element. When it opens it is placed under the anchor and the first control inside gets focus. Position
 * is written through the CSSOM, which the CSP allows.
 */
export function Popover({ anchorId, label, children }: PopoverProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const anchor = document.getElementById(anchorId);
    // A typo in the id, or an anchor rendered elsewhere, leaves a popover nothing can open: say so in development.
    if (!anchor && import.meta.env.DEV)
      console.warn(`Popover "${label}": no element with id "${anchorId}" to open it`);
    anchor?.setAttribute('popovertarget', id);
    return () => anchor?.removeAttribute('popovertarget');
  }, [anchorId, id, label]);

  const place = () => {
    const el = ref.current;
    const anchor = document.getElementById(anchorId);
    if (!el || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const maxLeft = Math.max(EDGE, window.innerWidth - el.offsetWidth - EDGE);
    el.style.top = `${rect.bottom + GAP}px`;
    el.style.left = `${Math.min(Math.max(EDGE, rect.left), maxLeft)}px`;
  };

  return (
    <div
      ref={ref}
      id={id}
      popover="auto"
      role="dialog"
      aria-label={label}
      onToggle={(e) => {
        if (e.newState !== 'open') return;
        place();
        ref.current
          ?.querySelector<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')
          ?.focus();
      }}
      className="font-text fixed inset-auto m-0 max-h-[70dvh] max-w-[calc(100dvw-1rem)] overflow-y-auto overscroll-contain rounded-card bg-line p-3 text-body text-ink shadow-lg"
    >
      {children}
    </div>
  );
}
