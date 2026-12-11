import { useId, type ReactNode } from 'react';
import { cn } from '../lib/utils';
import { useModalDialog } from './use-modal-dialog';

export type DialogProps = {
  open: boolean;
  /** Escape or a tap on the backdrop; the parent owns `open` and sets it to false. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** The buttons row, e.g. a quiet "Cancel" and a primary action. */
  actions: ReactNode;
};

/**
 * A confirmation card on a native modal `<dialog>`: focus trap, inert page, Escape and backdrop come from the
 * platform, nothing injects a style (ADR-0013). Content is rendered only while open.
 */
export function Dialog({ open, onClose, title, children, actions }: DialogProps) {
  const titleId = useId();
  const { ref, handlers } = useModalDialog({ open, onClose });
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      {...handlers}
      className={cn(
        'm-0 h-dvh max-h-none w-dvw max-w-none items-center justify-center overscroll-contain bg-transparent p-4 backdrop:bg-ink/60 open:flex',
      )}
    >
      {open ? (
        <div className="font-text flex max-h-full w-full max-w-md flex-col gap-4 overflow-y-auto overscroll-contain rounded-card bg-line p-4 text-ink">
          <h2
            id={titleId}
            data-dialog-heading
            tabIndex={-1}
            className="font-display text-title font-bold"
          >
            {title}
          </h2>
          <div className="text-body">{children}</div>
          <div className="flex flex-wrap justify-end gap-2">{actions}</div>
        </div>
      ) : null}
    </dialog>
  );
}
