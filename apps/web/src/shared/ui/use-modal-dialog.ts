import { useEffect, useRef, type MouseEvent, type RefObject } from 'react';

const FOCUSABLE =
  '[data-autofocus], button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Options = {
  open: boolean;
  onClose: () => void;
  /** The caller closes the native dialog itself (after an exit animation) by calling `finishClose`. */
  deferClose?: boolean;
};

type ModalDialog = {
  ref: RefObject<HTMLDialogElement | null>;
  /** Closes the native dialog (once) and returns focus to the element that opened it. */
  finishClose: () => void;
  handlers: {
    onCancel: (e: { preventDefault: () => void }) => void;
    onClick: (e: MouseEvent<HTMLDialogElement>) => void;
    onClose: () => void;
  };
};

/**
 * Keeps a native modal `<dialog>` in step with the parent's `open` prop. The parent owns `open`:
 * Escape (`cancel`), a tap on the backdrop (a click on the dialog element itself) and a native close that
 * the parent did not ask for all call `onClose`; a parent setting `open=false` closes the dialog without
 * calling `onClose`, so there is no loop. The platform brings the focus trap and the inert page; this adds
 * the initial focus and the focus return.
 */
export function useModalDialog({ open, onClose, deferClose = false }: Options): ModalDialog {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const latest = useRef({ open, onClose });
  useEffect(() => {
    latest.current = { open, onClose };
  });

  const finishClose = () => {
    const dialog = ref.current;
    if (dialog?.open) dialog.close();
    // Restore explicitly: the platform does it too, but only for the focused element it remembered.
    const target = opener.current;
    opener.current = null;
    if (target?.isConnected) target.focus();
  };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (dialog.open) return;
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      const first = dialog.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? dialog.querySelector<HTMLElement>('[data-dialog-heading]'))?.focus();
    } else if (!deferClose) {
      finishClose();
    }
  }, [open, deferClose]);

  return {
    ref,
    finishClose,
    handlers: {
      onCancel: (e) => {
        e.preventDefault();
        latest.current.onClose();
      },
      onClick: (e) => {
        if (e.target === e.currentTarget) latest.current.onClose();
      },
      onClose: () => {
        // A close the parent did not ask for (the dialog is already shut but the parent still says open).
        if (latest.current.open && !ref.current?.open) latest.current.onClose();
      },
    },
  };
}
