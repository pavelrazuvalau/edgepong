import { useEffect, useState, type RefObject } from 'react';

const PENDING = '[data-catalog-pending]';

/**
 * True once nothing inside `ref` shows `[data-catalog-pending]` (a story still building its data). Watches the
 * subtree, since pending boxes appear and go after the first render.
 */
export function usePendingSettled(ref: RefObject<HTMLElement | null>): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const check = () => {
      if (root.querySelector(PENDING)) return false;
      setSettled(true);
      return true;
    };
    if (check()) return;
    const observer = new MutationObserver(() => {
      if (check()) observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true });
    return () => observer.disconnect();
  }, [ref]);
  return settled;
}
