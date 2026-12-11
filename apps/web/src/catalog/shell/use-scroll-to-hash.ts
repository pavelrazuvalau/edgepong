import { useEffect } from 'react';

/** The id named by the hash, or null when the hash is not valid percent-encoding (a hand-edited URL). */
function hashId(): string | null {
  const raw = window.location.hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    console.warn(`catalog: ignoring a malformed hash: #${raw}`);
    return null;
  }
}

function scrollToHash(): void {
  const id = hashId();
  if (id === null || id === '') return;
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ block: 'start' });
  const heading = target.querySelector<HTMLElement>('h2[tabindex="-1"]') ?? target;
  heading.focus({ preventScroll: true });
}

/**
 * With no item chosen the page opens at the top: a story that focuses something on mount (the game-end overlay)
 * has scrolled it away, so scroll back and take focus off the content. Focus outside `<main>` (the tree search)
 * stays where the user put it.
 */
function openAtTop(): void {
  window.scrollTo(0, 0);
  const active = document.activeElement;
  if (active instanceof HTMLElement && document.querySelector('main')?.contains(active))
    active.blur();
}

/**
 * Scrolls the element named by `location.hash` into view and focuses its heading once the page is `ready` (async
 * content settled) and its fonts are loaded, so the layout above the target no longer moves; later hash changes
 * (a link within the page) do the same. Without a hash the page is put back at the top.
 */
export function useScrollToHash(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void document.fonts.ready.then(() => {
      if (!live) return;
      if (window.location.hash.length > 1) scrollToHash();
      else openAtTop();
    });
    window.addEventListener('hashchange', scrollToHash);
    return () => {
      live = false;
      window.removeEventListener('hashchange', scrollToHash);
    };
  }, [ready]);
}
