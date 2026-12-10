// jsdom has no matchMedia. test-setup.ts installs this stub; tests flip `prefers-reduced-motion` with
// setPrefersReducedMotion(true).
type Listener = (e: MediaQueryListEvent) => void;

let reducedMotion = false;
const listeners = new Set<Listener>();

export function setPrefersReducedMotion(value: boolean): void {
  reducedMotion = value;
  for (const l of listeners) l({ matches: value } as MediaQueryListEvent);
}

export function resetMatchMedia(): void {
  reducedMotion = false;
  listeners.clear();
}

export function installMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList =>
      ({
        get matches() {
          return /prefers-reduced-motion:\s*reduce/.test(query) ? reducedMotion : false;
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
        addListener: (l: Listener) => listeners.add(l),
        removeListener: (l: Listener) => listeners.delete(l),
        dispatchEvent: () => false,
      }) as MediaQueryList,
  });
}
