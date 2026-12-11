import { AnimatePresence, animate, m, useMotionValue } from 'motion/react';
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { IconButton } from './icon-button';
import { MOTION, useMotionAvailable, useReducedMotion } from './motion';
import { useModalDialog } from './use-modal-dialog';

export type SheetProps = {
  open: boolean;
  /** Escape, a backdrop tap, the Close button or a drag past 30%; the parent owns `open` and sets it to false. */
  onClose: () => void;
  title: string;
  children: ReactNode;
};

const PANEL =
  'font-text flex max-h-[90dvh] w-full max-w-xl flex-col rounded-t-sheet bg-line text-ink';

/** A drag further than this share of the sheet height closes it; less springs back. */
const CLOSE_FRACTION = 0.3;

/** Drag-down-to-close on the handle: the motion value follows the pointer; past 30% closes, else springs back. */
function useSheetDrag(open: boolean, onClose: () => void, reduced: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const y = useMotionValue<number | string>('100%');
  const drag = useRef<{ startY: number; pointerId: number } | null>(null);
  const [drops, setDrops] = useState(0);
  const settle = () =>
    animate(y, 0, reduced ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 36 });

  // A drag past 30% only asks the parent to close. When the parent keeps `open` (it refused), the sheet must
  // not stay at the drop position: after the commit that follows the request, spring back.
  useEffect(() => {
    if (drops > 0 && open) settle();
    // settle only reads `y` and `reduced`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drops]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { startY: e.clientY, pointerId: e.pointerId };
    if (typeof e.currentTarget.setPointerCapture === 'function') {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    y.set(Math.max(0, e.clientY - drag.current.startY));
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const start = drag.current;
    drag.current = null;
    if (!start) return;
    const dragged = Math.max(0, e.clientY - start.startY);
    const height = panel.current?.getBoundingClientRect().height ?? 0;
    if (!cancelled && dragged > height * CLOSE_FRACTION) {
      onClose();
      setDrops((n) => n + 1);
      return;
    }
    settle();
  };
  return {
    panel,
    y,
    handle: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => endDrag(e, false),
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => endDrag(e, true),
    },
  };
}

function SheetHeader({
  titleId,
  title,
  onClose,
}: {
  titleId: string;
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 pr-1 pl-4">
      <h2
        id={titleId}
        data-dialog-heading
        tabIndex={-1}
        className="font-display text-title min-w-0 flex-1 truncate font-bold"
      >
        {title}
      </h2>
      <IconButton label={t('overlays.close')} onClick={onClose}>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round]"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </IconButton>
    </div>
  );
}

function SheetBody({
  titleId,
  title,
  onClose,
  handle,
  children,
}: {
  titleId: string;
  title: string;
  onClose: () => void;
  handle: ReturnType<typeof useSheetDrag>['handle'];
  children: ReactNode;
}) {
  return (
    <>
      <div
        data-testid="sheet-handle"
        aria-hidden="true"
        {...handle}
        className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center"
      >
        <span className="h-1 w-10 rounded-full bg-rule" />
      </div>
      <SheetHeader titleId={titleId} title={title} onClose={onClose} />
      <div
        role="region"
        aria-labelledby={titleId}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-6"
      >
        {children}
      </div>
    </>
  );
}

/**
 * A bottom sheet on a native modal `<dialog>` (ADR-0013). It slides up with Motion (`m.div`, CSSOM only), and
 * animates out before the dialog is closed. Reduced motion: no movement, the final state at once. Without a
 * `MotionProvider` above it (`m` components throw there) the sheet renders a plain panel and closes immediately.
 * The page does not scroll behind it (inert page + `overscroll-behavior: contain` on the content,
 * `html:has(dialog:modal)` in tokens.css); long content scrolls inside the sheet.
 */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const titleId = useId();
  const reduced = useReducedMotion();
  const animated = useMotionAvailable();
  const { ref, finishClose, handlers } = useModalDialog({ open, onClose, deferClose: animated });
  const transition = reduced
    ? { duration: 0 }
    : { duration: MOTION.move / 1000, ease: MOTION.easeOut };

  const { panel, y, handle } = useSheetDrag(open, onClose, reduced);

  const body = (
    <SheetBody titleId={titleId} title={title} onClose={onClose} handle={handle}>
      {children}
    </SheetBody>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      {...handlers}
      className="m-0 h-dvh max-h-none w-dvw max-w-none items-end justify-center overflow-hidden overscroll-contain bg-transparent p-0 backdrop:bg-ink/60 open:flex"
    >
      {animated ? (
        <AnimatePresence onExitComplete={finishClose}>
          {open ? (
            <m.div
              key="panel"
              ref={panel}
              data-testid="sheet-panel"
              style={{ y }}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={transition}
              className={PANEL}
            >
              {body}
            </m.div>
          ) : null}
        </AnimatePresence>
      ) : open ? (
        <div ref={panel} data-testid="sheet-panel" className={PANEL}>
          {body}
        </div>
      ) : null}
    </dialog>
  );
}
