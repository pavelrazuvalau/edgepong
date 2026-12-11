import { useEffect } from 'react';

function scrollToHash(): void {
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (id === '') return;
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ block: 'start' });
  const heading = target.querySelector<HTMLElement>('h2[tabindex="-1"]') ?? target;
  heading.focus({ preventScroll: true });
}

/**
 * Scrolls the element named by `location.hash` into view and focuses its heading once the page is `ready` (async
 * content settled) and its fonts are loaded, so the layout above the target no longer moves; later hash changes
 * (a link within the page) do the same.
 */
export function useScrollToHash(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) scrollToHash();
    });
    window.addEventListener('hashchange', scrollToHash);
    return () => {
      live = false;
      window.removeEventListener('hashchange', scrollToHash);
    };
  }, [ready]);
}
