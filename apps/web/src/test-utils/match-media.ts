// jsdom has no matchMedia. test-setup.ts installs this stub; tests flip `prefers-reduced-motion` with
// setPrefersReducedMotion(true) and any other query with setMediaMatches(query, true).
type Listener = (e: MediaQueryListEvent) => void;

const REDUCED = /prefers-reduced-motion:\s*reduce/;

/** Queries the test made true (exact query text); everything else is false. */
const matching = new Set<string>();
let reducedMotion = false;
const listeners = new Map<Listener, string>();

const matches = (query: string): boolean =>
  REDUCED.test(query) ? reducedMotion : matching.has(query);

function notify(affected: (query: string) => boolean): void {
  for (const [listener, query] of listeners) {
    if (affected(query)) listener({ matches: matches(query), media: query } as MediaQueryListEvent);
  }
}

export function setPrefersReducedMotion(value: boolean): void {
  reducedMotion = value;
  notify((query) => REDUCED.test(query));
}

/** Makes `query` (the exact text passed to matchMedia) match or not, and tells its listeners. */
export function setMediaMatches(query: string, value: boolean): void {
  if (value) matching.add(query);
  else matching.delete(query);
  notify((q) => q === query);
}

export function resetMatchMedia(): void {
  reducedMotion = false;
  matching.clear();
  listeners.clear();
}

export function installMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList =>
      ({
        get matches() {
          return matches(query);
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, l: Listener) => listeners.set(l, query),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
        addListener: (l: Listener) => listeners.set(l, query),
        removeListener: (l: Listener) => listeners.delete(l),
        dispatchEvent: () => false,
      }) as MediaQueryList,
  });
}
