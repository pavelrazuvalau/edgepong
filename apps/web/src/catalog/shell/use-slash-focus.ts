import { useEffect, type RefObject } from 'react';

/** Whether typing a "/" here would write it: a text field, a text area, a select or editable content. */
function takesText(el: Element | null): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'color', 'file'].includes(
      el.type,
    );
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

/** "/" anywhere on the page focuses the field behind `ref`, unless focus is in something that takes text. */
export function useSlashFocus(ref: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (
        takesText(document.activeElement) ||
        takesText(e.target instanceof Element ? e.target : null)
      )
        return;
      const field = ref.current;
      if (!field) return;
      e.preventDefault();
      field.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [ref]);
}
