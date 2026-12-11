# ADR-0013: Client UI — native overlays, Motion in the client only

- **Status:** Accepted · 2026-12-10 (decided by the owner in the Phase 5 design brainstorm)
- **Relates to:** [ADR-0004](0004-react-pwa-capacitor.md) (React PWA client), [04-auth](../04-auth.md) (the CSP the server
  sends, `style-src 'self'`). Supersedes nothing; resolves the "known caveat" recorded in
  [01-stack §3.1](../01-stack.md#31-ui-kit-and-styling).

## Context

The server sends a strict CSP: `style-src 'self'`, no `'unsafe-inline'`, no nonce. Radix scroll-lock (dialogs, sheets)
injects a `<style>` element and would be blocked. Phase 5 also adds animation to the scorer, the match summary and the
display page, which must stay free of React so it loads fast on weak Smart TVs.

Options for overlays (dialogs, sheets, popovers):

- **A — native `<dialog>` and the Popover API; Radix primitives only where they inject no `<style>`.** Chosen. The
  native dialog brings the focus trap, `Escape`, the backdrop and inertness of the page; the CSP stays strict.
- **B — `style-src 'self' 'unsafe-inline'`:** any shadcn component as is, but the CSP is weakened.
- **C — a per-response nonce:** strict CSP with full Radix, but an offline PWA serves a cached `index.html`, so the
  nonce goes stale.

Options for animation:

- **A — native CSS + Web Animations API + View Transitions, own helpers:** no dependencies, but springs, layout (FLIP)
  animations and presence are ours to build and tune.
- **B — Motion (`motion`, formerly framer-motion) in the React client.** Chosen. Springs, layout and presence
  animations out of the box; about 30–40 kB in the client bundle only.

## Decision

- Overlays use `<dialog>` and the Popover API. A Radix primitive is allowed only after the catalog CSP test shows it
  injects no `<style>`. The CSP is unchanged.
- Motion is used in the React client only. Motion animates through the CSSOM (`element.style`) and WAAPI, which
  `style-src 'self'` allows. **`AnimatePresence mode="popLayout"` is forbidden:** it injects a `<style>` (`PopChild`);
  a lint rule and the catalog CSP test enforce it.
- The display page (`display.html`) uses no React and no Motion: its animations (digit pop, serve ball, game-end
  banner, winner shot) use the Web Animations API directly.
- Styles are plain CSS plus Tailwind 4 utilities; no CSS preprocessor.
- Fonts are self-hosted (`@fontsource/fira-sans`, `@fontsource/fira-sans-condensed`); no CDN, which also keeps the
  app usable offline.

## Consequences

- ➕ The CSP keeps blocking injected styles; no nonce handling in an offline PWA.
- ➕ Focus management and inertness of overlays come from the platform.
- ➕ Springs, layout and presence animation without building them.
- ➖ shadcn components built on Radix overlays cannot be copied as is; each is checked or rewritten on `<dialog>`.
- ➖ About 30–40 kB of Motion in the client bundle; the display page needs its own WAAPI code.
- ➖ A forbidden `popLayout` is a rule to remember; the lint rule and the catalog CSP test are the guard.
