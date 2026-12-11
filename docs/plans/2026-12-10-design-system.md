# Phase 5 — design system, catalog and thin prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the approved Phase 5 design into code: tokens, motion system and components in `apps/web/src/shared/ui`,
a catalog entry outside the app that shows and tests them, and a thin prototype (scorer → summary with confirmation,
new-match settings + toss, enter result) running on the real app core over an in-memory store.

**Architecture:** `apps/web` gets a third Vite entry, `catalog.html`, built by its own config and never part of the
production build. Components are presentational (props in, callbacks out); the prototype's logic lives in FSD slices
(`entities/match`, `features/*`, `widgets/*`) that call `@edgepong/app-core` through a React context, so Phase 6 can mount
the same slices in app routes over IndexedDB. Animations use Motion in the React client and WAAPI elsewhere; overlays
use native `<dialog>` and the Popover API so the CSP stays `style-src 'self'`.

**Tech Stack:** React 19, Vite 8, Tailwind 4 (`@theme`), Motion 15 (`motion/react`, `LazyMotion` + `m`), `@fontsource`
Fira Sans / Fira Sans Condensed, Vitest + Testing Library (jsdom), Playwright 1.65.2 + `@axe-core/playwright`,
`@edgepong/app-core`, `@edgepong/domain`, `@edgepong/contracts`.

**Spec:** [`docs/specs/2026-12-10-design-system-design.md`](../specs/2026-12-10-design-system-design.md) — read it in full
first; section numbers below (§n) refer to it. Mock-ups: `.superpowers/brainstorm/51929-1796921449/content/01…15`
(copied to `docs/design/mockups/` in Task 1).

## Global Constraints

- CSP is exactly `apps/server/src/platform/http/security-headers.ts` `CONTENT_SECURITY_POLICY`; no `<style>` element, no
  inline `style=` in HTML, no nonce, no `'unsafe-inline'` (§3). Style changes from JS only via the CSSOM / WAAPI.
- Styles are plain CSS + Tailwind 4 utilities; no Sass/Less/Stylus (Tailwind 4 is not built for preprocessors). Tokens
  live in `@theme`; component CSS beyond utilities uses native nesting, `@layer`, container queries.
- Never use `AnimatePresence mode="popLayout"` (it injects `<style>`); Motion only in the React client, never in
  `src/display/` (§3).
- Fonts: `@fontsource/fira-sans` (400, 600) and `@fontsource/fira-sans-condensed` (600, 700, 800), latin + cyrillic
  subsets, self-hosted; no CDN (§4.2).
- Colour tokens and values exactly as spec §4.1; motion tokens exactly as §5 (`dur-instant` 120 ms, `dur-quick` 250 ms,
  `dur-move` 350–450 ms, each scene beat ≤ 900 ms, `ease-out` `cubic-bezier(.2,.8,.2,1)`, `ease-in-out`
  `cubic-bezier(.65,0,.35,1)`).
- Touch targets ≥ 48 × 48 px; WCAG 2.2 AA contrast; up/down colour never the only signal (§4.1, §4.3).
- Viewport presets (§4.5): `phone-s` 320×640, `phone` 390×844, `phone-land` 844×390, `tablet` 820×1180,
  `tablet-land` 1180×820, `desktop` 1280×800, `tv` 1920×1080.
- Every visible string through i18n keys in `apps/web/src/shared/i18n/en.json` (PL-3); sentence case, no all-caps labels.
- Reduced motion shows the final frame; every sequence skippable by tap; tap-to-skip never confirms (§5, §7.3).
- The client never decides scoring rules: it renders the core's state; "does this point end the match" is answered by
  `foldMatch` from `@edgepong/domain`, the same rules the core uses (§1 anti-goals).
- Randomness only through an injected `RandomSource`; time only through injected clocks/fake timers (06 §5).
- FSD import rules (`app → pages → widgets → features → entities → shared`, slices only via `index.ts`); `src/catalog`
  plays the `app` role and nothing in `src/` imports it.
- TDD: each test is run and seen failing for the right reason before the code exists; failure paths tested; Playwright
  `retries: 0`. Commits: Conventional Commits, scope `web` / `app-core` / `e2e` / `docs` / `ci`, cite requirement IDs.
- Living docs change in the same commit as the behaviour they describe.

## Review Focus

1. **A save that fails on Confirm** (store commit rejected) — the summary must show the error in place and bring back
   Confirm / Back to scoring, never show Elo or "Play again" (Task 11, test `confirm failure keeps the decision`).
2. **Undo across a game boundary and right after Back to scoring** — the decisive point was never stored, so undo must
   remove the previous stored point, not the discarded one (Task 9, test `undo after back-to-scoring removes the last stored point`).
3. **Edit form with a target below the current score** — must be rejected with a message ("Use undo to remove points"),
   never a negative batch (Task 9, test `planScoreEdit rejects a lower target`).
4. **Very long and Cyrillic names on the scorer, summary and rows at 320 px and phone landscape** — ellipsis, no page
   overflow (Task 2 sweep + stories in Tasks 5, 6, 8, 10, 11).
5. **A deuce run with two-digit scores ("23 : 21") and a 21-point game** — digits keep fixed slots, the edit form and
   enter-result accept them (Tasks 8, 9, 12, stories `score-digit/two-digits`, test `planScoreEdit handles deuce runs`).

---

## File structure

```
apps/web/
├─ catalog.html                         catalog entry (not in the production build)
├─ vite.catalog.config.ts               catalog build/preview: own outDir dist-catalog, CSP headers on preview
├─ scripts/check-build-output.mjs       + fails on any catalog chunk in dist/
└─ src/
   ├─ catalog/                          plays the "app" role; imported by nothing
   │  ├─ main.tsx · catalog-app.tsx     index + single-story view (?story=<id>), viewport frame
   │  ├─ registry.ts                    Story type, all stories, window.__CATALOG__ (ids) for Playwright
   │  ├─ stories/*.stories.tsx          one file per component group
   │  └─ flows/                         prototype world (in-memory core) + flow stories
   ├─ shared/
   │  ├─ ui/tokens.css                  @theme colour/space/radius/type tokens
   │  ├─ ui/fonts.ts                    @fontsource imports
   │  ├─ ui/motion/                     tokens.ts · use-reduced-motion.ts · sequence.ts · random.ts · index.ts
   │  ├─ ui/*.tsx                       controls, structure, overlays (one component per file)
   │  ├─ ui/table/*.tsx                 court, serve-ball, score-digit, game-chip, game-end-overlay, saving-ball
   │  └─ api/core/                      core-context.tsx (CoreProvider/useCore) · system-clock.ts · uuid-v7-ids.ts · noop-logger.ts
   ├─ entities/match/                   model/score-edit.ts · model/toss.ts · model/decisive.ts · index.ts
   ├─ features/score-match/             model/use-scorer-session.ts · index.ts
   ├─ features/start-match/             ui/match-settings.tsx · ui/toss-control.tsx · index.ts
   ├─ features/record-result/           ui/enter-result-form.tsx · index.ts
   ├─ widgets/scorer/                   ui/scorer-screen.tsx · ui/referee-sheet.tsx · ui/edit-score-form.tsx · index.ts
   └─ widgets/match-summary/            ui/match-summary.tsx · model/summary-sequence.ts · index.ts
packages/app-core/package.json          + export "./in-memory" (the in-memory store without test-runner imports)
e2e/
├─ playwright.catalog.config.ts         catalog project: webServer = catalog static server, container-only snapshots
├─ catalog/serve.mjs                    static server for dist-catalog with the production security headers
├─ catalog/*.spec.ts                    sweep (snapshot, axe, overflow, CSP) + flow tests
└─ scripts/catalog-in-container.sh      runs the catalog suite in mcr.microsoft.com/playwright:v1.65.2-noble
docs/design/                            README.md + mockups/ (standalone HTML + fonts)
docs/adr/0013-client-ui-native-overlays-and-motion.md
```

**Out of this plan (Phase 6, as spec §9 and §11 say):** the display page and the LM-7 match feed, EloChart,
BracketCanvas, GroupTable, leaderboard reorder, Rally, the opponent picker, app routes over IndexedDB.

---

### Task 1: Records — ADR-0013, living docs, PRD LM-7, kept mock-ups

**Files:**
- Create: `docs/adr/0013-client-ui-native-overlays-and-motion.md`, `docs/design/README.md`,
  `docs/design/mockups/*.html` + `docs/design/mockups/fonts/*`, `docs/design/build-mockups.mjs`
- Modify: `docs/02-prd.md` (§4.7 add LM-7, §7 row 5 link the spec), `docs/01-stack.md` (§3.1 caveat resolved → ADR-0013;
  §6 add Motion 15 and the self-hosted Fira fonts; §3.1 note: plain CSS + Tailwind, no preprocessor), `docs/05-live-scoring.md` (§1 "Scorer UI" paragraph),
  `docs/06-engineering-rules.md` (§5 testing table row "Catalog"; new rule "motion review"), `docs/README.md` (document
  types: `docs/design/`; later decisions row for ADR-0013), `docs/plans/README.md` (index row)

**Interfaces:** Produces the decisions later tasks cite; no code.

- [ ] **Step 1: Write ADR-0013** (format as ADR-0012: Status Accepted · 2026-12-10, Relates to ADR-0004 and 04-auth CSP,
  supersedes nothing). Decision: overlays on `<dialog>` / Popover API, Radix only where it injects no `<style>`; CSP
  unchanged; Motion in the React client only, display uses WAAPI; `popLayout` forbidden. Options and consequences from
  spec §3 tables.
- [ ] **Step 2: Living docs.** LM-7 row exactly: `LM-7 | **Local scoreboard window:** in local mode the scoreboard page can
  be opened in another window or tab of the same browser on the same device (e.g. a laptop with a TV as a second
  screen) and follows the match being scored; phones need the server (Phase 9) | S`. 05 scorer UI: the main screen keeps
  `+1` halves, Undo, Referee, Edit; the Referee sheet has per-player time-out and next card, Let, Server is…, Expedite,
  Retired/walkover; **no point-reason buttons**; the expedite return counter awards `expedite-13-returns`. 06: "Every
  UI feature states where motion helps, which kind, and how it degrades under reduced motion"; "every `shared/ui`
  component has catalog stories for its states and content extremes (spec §4.5)".
- [ ] **Step 3: Kept mock-ups.** `docs/design/build-mockups.mjs` (Node, no deps) wraps each companion fragment
  01–15 (skip `13-waiting`) in the companion's `frame-template.html` CSS, replaces Google Fonts `<link>`s with local
  `@font-face` rules pointing to `fonts/` (copy the woff2 files of Saira, Saira Condensed, Fira Sans, Fira Sans
  Condensed from `@fontsource` packages in the store, or download once and commit), defines a no-op `toggleSelect`,
  and writes `docs/design/mockups/NN-name.html`. README lists each file with what was decided on it (spec §2 table).
- [ ] **Step 4: Verify** each mock-up opens offline: `grep -L "fonts.googleapis" docs/design/mockups/*.html` lists all
  files; open two in the Playwright MCP browser with the network blocked and check fonts render.
- [ ] **Step 5: Format and commit**

```bash
pnpm format:check
git add docs && git commit -m "docs: ADR-0013, LM-7 and the kept Phase 5 mock-ups"
```

---

### Task 2: Catalog entry, isolation and the Playwright sweep

**Files:**
- Create: `apps/web/catalog.html`, `apps/web/vite.catalog.config.ts`, `apps/web/src/catalog/{main.tsx,catalog-app.tsx,registry.ts,viewports.ts}`,
  `apps/web/src/catalog/stories/foundations.stories.tsx` (one placeholder story `foundations/smoke`),
  `e2e/playwright.catalog.config.ts`, `e2e/catalog/serve.mjs`, `e2e/catalog/sweep.spec.ts`, `e2e/catalog/csp.spec.ts`,
  `e2e/scripts/catalog-in-container.sh`
- Modify: `apps/web/package.json` (scripts `catalog:dev`, `catalog:build`), `apps/web/scripts/check-build-output.mjs`,
  `.dependency-cruiser.cjs`, `e2e/package.json` (devDependency `@axe-core/playwright` 4.14.1; script `catalog`),
  `.github/workflows/ci.yml` (job `catalog`), `turbo.json` if a new task needs env, `.gitignore` (`apps/web/dist-catalog`)

**Interfaces:**
- Produces: `type Story = { id: string; title: string; group: string; surface: 'page' | 'table'; render: () => ReactNode }`
  and `registerStories(stories: Story[])` in `src/catalog/registry.ts`; every later task adds a `*.stories.tsx` file and
  registers it in `registry.ts`. `?story=<id>` renders one story alone on its surface; `window.__CATALOG__ = { ids: string[] }`.
- Produces: `VIEWPORTS` (names and sizes from Global Constraints) in `src/catalog/viewports.ts` and the same literal list
  in `e2e/catalog/viewports.ts`.

- [ ] **Step 1: Write the failing Playwright tests.**
  `csp.spec.ts`: `serves the production security headers` — `GET /catalog.html` header `content-security-policy` equals
  the literal used by `e2e/tests/security-headers.spec.ts` (move that literal to `e2e/support/csp.ts` and import it in
  both). `no CSP violation on any story` — before each story load, `page.addInitScript` registers a
  `securitypolicyviolation` listener pushing to `window.__violations`; assert empty.
  `sweep.spec.ts`: reads `window.__CATALOG__.ids` from the index, then for every id × every viewport:
  `emulateMedia({ reducedMotion: 'reduce' })`, `toHaveScreenshot(\`${id}--${viewport}.png\`)`,
  `new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()` → no violations, and
  `document.documentElement.scrollWidth <= window.innerWidth` plus no element of `[data-catalog-story] *` whose
  `scrollWidth > clientWidth + 1` without `overflow: hidden`/`text-overflow: ellipsis` (`no overflow`).
- [ ] **Step 2: Run and see them fail** — `pnpm --filter @edgepong/e2e catalog` → FAIL (no server / no catalog).
- [ ] **Step 3: Implement.** `vite.catalog.config.ts` merges `vite.config.ts` but sets `build.outDir: 'dist-catalog'`,
  `rollupOptions.input: { catalog: 'catalog.html' }`, drops the PWA plugin. `serve.mjs`: `node:http` static server for
  `apps/web/dist-catalog` on `CATALOG_PORT` (default 4178), sending the CSP literal (a copy: `csp.spec.ts` guards that it equals
  the server's), `nosniff`, `no-referrer`. `playwright.catalog.config.ts`: `testDir: 'catalog'`, `retries: 0`, `webServer: { command: 'node
  catalog/serve.mjs', port: 4178 }`, `snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}'`,
  `expect.toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0 }`, and `ignoreSnapshots: !process.env.CATALOG_IN_CONTAINER`
  (snapshots only in the container). `catalog-in-container.sh`: builds the catalog on the host
  (`pnpm --filter @edgepong/web catalog:build`), then `docker run --rm -e CATALOG_IN_CONTAINER=1 -v "$PWD":/work -w
  /work/e2e mcr.microsoft.com/playwright:v1.65.2-noble npx playwright test -c playwright.catalog.config.ts "$@"`.
  `check-build-output.mjs`: fail if `dist/catalog.html` exists or any `assets/catalog-*` file. depcruise: new rules
  `catalog-isolated` (nothing under `apps/web/src` except `src/catalog` imports `src/catalog`) and `in-memory-only-catalog`
  (only `src/catalog` and `*.spec.ts(x)` files may import `@edgepong/app-core/in-memory`). CI job `catalog` (needs `check`): container
  `mcr.microsoft.com/playwright:v1.65.2-noble`, install pnpm, `pnpm install --frozen-lockfile`, `pnpm turbo run build
  --filter @edgepong/web...`, `pnpm --filter @edgepong/web catalog:build`, `CATALOG_IN_CONTAINER=1 pnpm --filter
  @edgepong/e2e catalog`, upload the report on failure.
- [ ] **Step 4: Generate baselines and pass** — `e2e/scripts/catalog-in-container.sh --update-snapshots`, then
  `e2e/scripts/catalog-in-container.sh` → PASS; `pnpm --filter @edgepong/web build` → "Build output check passed.";
  `pnpm depcruise` → no violations. Prove the guards: temporarily import `src/catalog/registry` from `src/app/app.tsx`
  → depcruise fails; revert.
- [ ] **Step 5: Commit** — `git commit -m "feat(web): catalog entry outside the app, with snapshot, a11y, overflow and CSP sweep"`

---

### Task 3: Tokens, fonts, theme colours and the Foundations stories

**Files:**
- Create: `apps/web/src/shared/ui/tokens.css`, `apps/web/src/shared/ui/fonts.ts`,
  `apps/web/src/catalog/stories/foundations.stories.tsx` (replace the placeholder)
- Modify: `apps/web/src/app/styles.css` (`@import` tokens), `apps/web/package.json` (deps `@fontsource/fira-sans`
  5.x, `@fontsource/fira-sans-condensed` 5.x — check the latest with `npm view`), `apps/web/vite.config.ts` and
  `apps/web/index.html` (`theme_color` / `background_color` / `<meta name="theme-color">` → `#16375F`),
  `apps/web/src/shared/ui/index.ts`
- Test: `apps/web/src/shared/ui/tokens.spec.ts`

**Interfaces:**
- Produces Tailwind utilities from `@theme`: colours `table-deep`, `table`, `line`, `ball`, `on-ball`, `page`, `ink`,
  `rule`, `up`, `down`, `up-dark`, `down-dark`, `card-yellow`, `card-red`; fonts `font-display` (Fira Sans Condensed)
  and `font-text` (Fira Sans); radii `rounded-control` 4px, `rounded-card` 6px, `rounded-sheet` 14px; type steps
  `text-caption` … `text-score` (rem values from spec §4.2).

- [ ] **Step 1: Failing test** `tokens.spec.ts`: parses `tokens.css` as text and asserts every colour token from spec
  §4.1 with its exact hex value (table-driven: `['table-deep', '#16375F'], ['table', '#1F4E8C'], …`), and that no
  other hex colour appears in `src/shared/ui/**/*.tsx` (grep the files: colours only via tokens).
- [ ] **Step 2: Run** `pnpm --filter @edgepong/web test tokens` → FAIL (file missing).
- [ ] **Step 3: Implement** tokens, fonts (`import '@fontsource/fira-sans/400.css'` etc. — latin and cyrillic are in the
  default CSS), Foundations stories: `foundations/colours` (swatches with contrast ratio text), `foundations/type`
  (scale with Latin and Cyrillic samples, tabular digits "23 : 21"), `foundations/space-radius`.
- [ ] **Step 4: Pass** — unit test PASS; `e2e/scripts/catalog-in-container.sh --update-snapshots -g foundations` then the
  full sweep PASS (axe passes on the swatches page).
- [ ] **Step 5: Commit** — `feat(web): design tokens, Fira fonts and foundations stories`

---

### Task 4: Motion module — tokens, reduced motion, sequence, random source

**Files:**
- Create: `apps/web/src/shared/ui/motion/{tokens.ts,use-reduced-motion.ts,sequence.ts,random.ts,motion-provider.tsx,index.ts}`
- Create tests: `apps/web/src/shared/ui/motion/sequence.spec.ts`, `random.spec.ts`
- Modify: `apps/web/package.json` (dep `motion` 15.0.2), `apps/web/src/test-setup.ts` (`matchMedia` stub that tests can
  flip), `apps/web/eslint.config.js` (rule `no-restricted-syntax` forbidding the JSX attribute `mode="popLayout"`;
  `no-restricted-imports` of `motion*` under `src/display/**`), `apps/web/src/catalog/stories/foundations.stories.tsx`
  (story `foundations/motion` with buttons replaying each token)

**Interfaces:**
- Produces `MOTION = { instant: 120, quick: 250, move: 400, beatMax: 900, easeOut: [0.2,0.8,0.2,1], easeInOut: [0.65,0,0.35,1] } as const`.
- Produces `useReducedMotion(): boolean` (wraps Motion's hook so tests can stub it).
- Produces `type Beat = { name: string; run: (ctx: { instant: boolean; signal: AbortSignal }) => Promise<void> }` and
  `createSequence(beats: readonly Beat[], opts: { instant: boolean }): { run(): Promise<'done' | 'skipped'>; skip(): void; readonly current: string | null }`.
- Produces `interface RandomSource { nextUint32(): number }`, `cryptoRandom(): RandomSource`,
  `seededRandom(seed: number): RandomSource` (mulberry32).
- Produces `<MotionProvider>` (`LazyMotion features={domAnimation} strict` + `MotionConfig reducedMotion="user"`).

- [ ] **Step 1: Failing tests** (fake timers): `runs beats in order` (names recorded `['a','b','c']`);
  `skip jumps to the final frame` (after `skip()` the remaining beats run with `instant: true` and `run()` resolves
  `'skipped'`); `instant sequence never waits` (no timer advanced, resolves `'done'`); `a beat that throws rejects run
  and later beats do not start`; `seededRandom is deterministic` (same seed → same first 5 values; different seeds differ);
  `cryptoRandom uses crypto.getRandomValues` (spy).
- [ ] **Step 2: Run** → FAIL (module missing).
- [ ] **Step 3: Implement** the module; `MotionProvider` wraps the catalog root (and later the app root in Phase 6).
- [ ] **Step 4: Pass** unit tests; lint proves the guards: a temp `mode="popLayout"` in a story fails `pnpm --filter
  @edgepong/web lint`; revert.
- [ ] **Step 5: Commit** — `feat(web): motion tokens, sequence helper and random source`

---

### Task 5: Controls

**Files:**
- Create: `apps/web/src/shared/ui/{button,icon-button,segmented-control,switch,text-field,search-field,score-field,stepper}.tsx`
  with `*.spec.tsx` each; `apps/web/src/catalog/stories/controls.stories.tsx`
- Modify: `apps/web/src/shared/ui/index.ts`, `apps/web/src/shared/i18n/en.json`

**Interfaces:**
- `Button({ variant: 'primary' | 'secondary' | 'quiet'; surface?: 'page' | 'table'; busy?: boolean; ...ButtonHTMLAttributes })`
  — primary = `ball` on `on-ball` text; min 48 px high.
- `SegmentedControl<T extends string>({ label: string; options: readonly { value: T; label: string }[]; value: T; onChange(v: T): void })`
  — radio-group semantics (`role="radiogroup"`, arrow keys); 2–4 options.
- `Switch({ label: string; checked: boolean; onChange(v: boolean): void })` — `role="switch"`.
- `TextField`, `SearchField({ autoFocus?: boolean; onQuery(q: string): void })`.
- `ScoreField({ label: string; value: number | null; onChange(v: number | null): void; onComplete?(): void; max: number })`
  — `inputMode="numeric"`, accepts 0…`max` (scores use 99), calls `onComplete` after two digits or on blur with a value
  (a single digit does not advance: "1" may become "11").
- `Stepper({ label: string; value: number; min: number; onChange(v: number): void })`.

- [ ] **Step 1: Failing tests** per component: roles and accessible names; keyboard (segmented arrow keys wrap, switch
  Space toggles); `ScoreField` rejects non-digits and `> max`, calls `onComplete` after "11" and on blur after "7", not after "1"; clears to `null`; `Stepper` never goes
  below `min`; `Button busy` sets `aria-busy` and ignores clicks.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; stories per state (default, focus, disabled, busy) on both surfaces, extremes: segmented
  with 4 options at 320 px, long label text field, Cyrillic label.
- [ ] **Step 4: Pass** unit tests; container sweep with updated snapshots for `controls/*`.
- [ ] **Step 5: Commit** — `feat(web): design-system controls`

---

### Task 6: Structure and list states

**Files:**
- Create: `apps/web/src/shared/ui/{top-bar,tab-bar,side-rail,list-row,section-header,badge,delta,empty-state,inline-error,banner,list-view}.tsx`
  with specs; `apps/web/src/catalog/stories/structure.stories.tsx`
- Modify: `index.ts`, `en.json`

**Interfaces:**
- `TopBar({ title: string; switcher?: { items: readonly { id: string; label: string }[]; currentId: string; onSelect(id: string): void }; actions?: ReactNode })`
  — no arrow and no menu when `items.length === 1`; a search field inside the switcher when `items.length > 8`.
- `TabBar({ items: readonly [Tab, Tab, Tab, Tab]; current: string; onSelect(id: string): void })` (exactly 4) and
  `SideRail` with the same props but `readonly Tab[]`; `AppFrame` chooses by container width ≥ 820 px.
- `ListRow({ leading?: ReactNode; title: string; meta?: string; trailing?: ReactNode; onClick?(): void })` — title one
  line with ellipsis, full text in `title` attribute.
- `Delta({ value: number; surface: 'page' | 'table' })` — "▲12" / "▼8" / "0", colour + glyph.
- `Badge({ kind: 'you' | 'lot' | 'yellow' | 'red' | 'timeout' })`.
- `ListView<T>({ items: readonly T[] | null; error?: string | null; renderItem(item: T): ReactNode; empty: { title: string; action?: ReactNode }; windowAbove?: number })`
  — `null` = loading; empty state; windowed rendering above `windowAbove` (default 200) using a fixed row height and
  `content-visibility`-free manual windowing (no new dependency).

- [ ] **Step 1: Failing tests:** switcher hidden for one league, searchable over 8; `Delta` text and `aria-label`
  ("up 12" / "down 8"); `ListView` renders loading, error, empty with action, and for 1 000 items renders fewer than
  100 rows in jsdom with a stubbed viewport height; `ListRow` sets `title` for truncation.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** with stories: lists empty / one / typical / 250 rows / long names /
  Cyrillic; top bar with 1, 3, 12 leagues; tab bar vs side rail at each viewport.
- [ ] **Step 4: Pass** unit + container sweep. **Step 5: Commit** — `feat(web): structure components and list states`

---

### Task 7: Overlays on native elements

**Files:**
- Create: `apps/web/src/shared/ui/{sheet,dialog,popover}.tsx` with specs; `apps/web/src/catalog/stories/overlays.stories.tsx`
- Modify: `apps/web/src/test-setup.ts` (stub `HTMLDialogElement.prototype.showModal/close` and `showPopover/hidePopover`
  where jsdom lacks them), `index.ts`

**Interfaces:**
- `Sheet({ open: boolean; onClose(): void; title: string; children: ReactNode })` — `<dialog>` + `showModal()`, slides
  up (`m.div`), drag down > 30% of its height or `Escape` or backdrop tap closes; returns focus to the opener.
- `Dialog({ open; onClose; title; children; actions: ReactNode })`.
- `Popover({ anchorId: string; children })` — Popover API (`popover="auto"`).

- [ ] **Step 1: Failing tests:** open calls `showModal`; `Escape` (the `cancel` event) calls `onClose`; focus returns
  to the opener; the sheet's title labels the dialog (`aria-labelledby`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; stories: sheet with short and long content (scrolls inside, page
  does not), dialog with two actions, popover; the catalog CSP test now covers them.
- [ ] **Step 4: Pass** unit + container sweep (CSP clean). **Step 5: Commit** — `feat(web): sheet, dialog and popover on native elements`

---

### Task 8: Table family primitives

**Files:**
- Create: `apps/web/src/shared/ui/table/{court,serve-ball,score-digit,game-chip,game-end-overlay,saving-ball,index.ts}.tsx`
  with specs; `apps/web/src/catalog/stories/table.stories.tsx`

**Interfaces:**
- `Court({ left: CourtSide; right: CourtSide; server: 'left' | 'right' | null; swapKey: number; onPoint?(side: 'left' | 'right'): void })`
  with `CourtSide = { name: string; points: number; gamesWon: number; marks?: readonly BadgeKind[] }` — each half is a
  `<button>` labelled "Point to {name}"; when `swapKey` changes the halves slide past each other (`ease-in-out`,
  `dur-move`); the net is the centre line.
- `ServeBall({ side: 'left' | 'right' })` — slides with `dur-move`.
- `ScoreDigit({ value: number; size: 'phone' | 'remote' | 'tv' })` — pops from below on change (`dur-quick`), fixed
  two-digit slot, tabular figures.
- `GameChip({ a: number; b: number; won: boolean; visible: boolean })`; `GameChips({ games: readonly { a: number; b: number }[]; winnerSide: 'A' | 'B' | null })` wraps.
- `GameEndOverlay({ title: string; detail: string; actionLabel: string; onAction(): void })`.
- `SavingBall({ label: string })` — ball bouncing on a line, `role="status"`.

- [ ] **Step 1: Failing tests:** `Court` halves are buttons with the names, tapping calls `onPoint('left')`; a name of
  45 characters is truncated with `title` set; `ScoreDigit` renders "23" in a fixed slot (class with `min-width: 2ch`);
  `GameChips` renders 1 and 7 chips and marks won ones; `SavingBall` has `role="status"` and the label;
  under `useReducedMotion() === true` no animation is started (spy on `element.animate`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; stories: court 0:0, 10:10 with serve on each side, 23:21, long
  and Cyrillic names, phone portrait/landscape and remote widths; chips 1/5/7; overlay; saving ball.
- [ ] **Step 4: Pass** unit + container sweep. **Step 5: Commit** — `feat(web): table family primitives (court, serve ball, score digit, chips)`

---

### Task 9: Core wiring and the scorer model

**Files:**
- Modify: `packages/app-core/package.json` (export `"./in-memory": { "types": "./dist/testing/in-memory-store.d.ts", "default": "./dist/testing/in-memory-store.js" }`),
  `packages/app-core/src/testing/in-memory-store.spec.ts` (or a new `exports.spec.ts`: importing the built subpath
  pulls no `vitest` — assert the module source has no `vitest` import), `apps/web/package.json` (deps
  `@edgepong/app-core`, `@edgepong/domain` workspace)
- Create: `apps/web/src/shared/api/core/{core-context.tsx,system-clock.ts,uuid-v7-ids.ts,noop-logger.ts,index.ts}`,
  `apps/web/src/entities/match/model/{score-edit.ts,toss.ts,decisive.ts}`, `apps/web/src/entities/match/index.ts`,
  `apps/web/src/features/score-match/model/use-scorer-session.ts`, `apps/web/src/features/score-match/index.ts`
- Tests: `score-edit.spec.ts`, `toss.spec.ts`, `decisive.spec.ts`, `uuid-v7-ids.spec.ts`, `use-scorer-session.spec.tsx`
  (over a real in-memory core)

**Interfaces:**
- `CoreProvider({ core: AppCore; ctx: Ctx; children })`, `useCore(): { core: AppCore; ctx: Ctx }`.
- `uuidV7Ids(random: RandomSource, clock: Clock): IdGenerator` (valid per `isUuidV7`), `systemClock: Clock`,
  `noopLogger: CoreLogger`.
- `planScoreEdit(state: LiveMatchState, target: { games: readonly GameScore[]; current: GameScore }): Result<readonly Side[], 'lower-than-current' | 'finished-game-changed' | 'invalid-game'>`
  — the sides of the points to append, ordered so no game ends before its target (interleave so the leader never reaches
  the winning condition early; the game winner's last point last).
- `drawToss(random: RandomSource): { serving: 'left' | 'right'; bounces: number }` — side from `nextUint32() % 2`,
  bounces uniform among {6…11} with matching parity (left = even, right = odd).
- `wouldFinish(rules: MatchRules, storedEvents: readonly ScoreEvent[], next: ScoreEvent): MatchState | null` — the
  finished `MatchState` from `foldMatch` when `next` ends the match, else `null`.
- `features/score-match` is the one session slice the spec's §13 point / undo / referee features share (they act on
  the same held decisive point, so they are not split).
- `useScorerSession(matchId: string): { view: MatchView | null; pending: { event: ScoreEvent; final: MatchState } | null; error: AppCoreError | null; point(side: Side): Promise<void>; undo(): Promise<void>; referee(event: ScoreEvent): Promise<void>; applyEdit(target): Promise<Result<void, string>>; confirm(): Promise<Result<{ matchId: string }, AppCoreError>>; backToScoring(): void }`
  — keeps the events it appended (eventIds from `useCore` ids); a point/event for which `wouldFinish` is non-null is held
  in `pending`, not sent; `confirm()` sends it with `confirmation: { confirmed: true }`; `backToScoring()` drops it.

- [ ] **Step 1: Failing tests:**
  - `planScoreEdit` — `0:0 → current 5:3` gives 8 sides with 5 × A, 3 × B; `finished games 11:8, 9:11 + current 2:0`
    from a fresh match never ends a game early (fold the result with `foldMatch` and compare games); `handles deuce
    runs` (13:11 target); `rejects a lower target` → `'lower-than-current'`; changing a finished game →
    `'finished-game-changed'`; an impossible game (11:10 finished) → `'invalid-game'`.
  - `drawToss` with `seededRandom` over 10 000 draws: left share within 0.48–0.52, every bounce count in 6…11, parity
    matches the side.
  - `wouldFinish` — the match-point point returns a finished state with the winner; any other point returns null; an
    undo returns null.
  - `uuidV7Ids` — 1 000 ids are unique and pass `isUuidV7`.
  - `use-scorer-session` over `createAppCore` + `createInMemoryStore`: points update `view.state`; the decisive point
    sets `pending` and the store still shows the match `live`; `confirm` finishes it with a confirmation; `undo after
    back-to-scoring removes the last stored point`; a rejected append (stub the store commit to fail) surfaces `error`
    and keeps the previous view.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.**
- [ ] **Step 4: Pass** — `pnpm --filter @edgepong/app-core test` and `pnpm --filter @edgepong/web test`; `pnpm depcruise`.
- [ ] **Step 5: Commit** — `feat(web): scorer session over the app core; score edit, toss and decisive-point models` (+ `feat(app-core): in-memory store subpath export`)

---

### Task 10: Scorer widget — buttons, remote layout, referee sheet, edit form

**Files:**
- Create: `apps/web/src/widgets/scorer/ui/{scorer-screen,referee-sheet,edit-score-form,expedite-counter}.tsx`,
  `apps/web/src/widgets/scorer/index.ts`, specs; `apps/web/src/catalog/stories/scorer.stories.tsx`

**Interfaces:**
- `ScorerScreen({ matchId: string; names: { A: string; B: string }; onFinished(summary: SummaryInput): void })` using
  `useScorerSession`; layout `phone` (< 600 px wide and portrait), `phone-land` (landscape, height < 500 px: side strip),
  `remote` (≥ 820 px: permanent referee column) chosen by container size.
- `SummaryInput` (exported from `widgets/match-summary`, Task 11) — names by side, left side, final `MatchState`,
  `rated`, and the session's `confirm` and `backToScoring` (as `back`).
- `RefereeSheet` sections per player in table order: Timeout (disabled when `timeoutsUsed[side]`), the next card
  (`Yellow` if not warned, else `Yellow-red` while `yellowReds < 2`, `Red` always), marks; common row Let, Server is…,
  Expedite (on → `ExpediteCounter` shows; 13 returns emits `point.won { side: receiver, reason: 'expedite-13-returns' }`),
  Retired / walkover… (dialog: reason + winner → `match.abandoned`).
- `EditScoreForm({ state: LiveMatchState; onApply(target): Promise<Result<void, string>> })` — finished games read-only,
  current game with steppers; the error "Use undo to remove points" for `lower-than-current`.

- [ ] **Step 1: Failing tests** (Testing Library over an in-memory core): tapping halves scores and moves the serve;
  Undo removes the last point; game end shows the overlay and "Next game" swaps halves (`swapKey` increments);
  timeout disabled after use; after a yellow the button reads "Yellow-red"; the expedite counter awards the point to the
  receiver after 13; the edit form turns "5:3" into 8 stored points; a lower target shows the undo message;
  the decisive point calls `onFinished` and nothing is stored as finished yet.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; stories (driven by a fake session): fresh, 10:10, game end overlay,
  referee sheet open with cards, edit form, 23:21, long/Cyrillic names — each at phone, phone-land, tablet, desktop.
- [ ] **Step 4: Pass** unit + container sweep. **Step 5: Commit** — `feat(web): scorer widget with referee sheet and edit form (LV-1, LV-2, LV-9)`

---

### Task 11: Match summary — story, confirm, saving, Elo, final actions

**Files:**
- Create: `apps/web/src/widgets/match-summary/{ui/match-summary.tsx,ui/winner-shot.tsx,model/summary-sequence.ts,index.ts}`,
  specs; `apps/web/src/catalog/stories/summary.stories.tsx`

**Interfaces:**
- `SummaryInput = { names: { A: string; B: string }; leftSide: Side; final: MatchState /* finished */; rated: boolean; leagueId: string; players: { A: string; B: string }; confirm(): Promise<Result<{ matchId: string }, AppCoreError>>; back(): void }`.
- `MatchSummary({ input: SummaryInput; onPlayAgain(): void; onBackToLeague(): void })`.
- Phases: `'story' → 'decision' → 'saving' → 'elo' → 'final'`; built with `createSequence`; tap during `story` skips to
  `decision`; tap during `elo` skips to `final`; tap never confirms. Elo from `core.rating.playerHistory` for both
  players, the entry with `matchId`; unrated → `final` directly after saving. Saving shows `SavingBall` for at least one
  bounce (`MOTION.move + MOTION.quick` ≈ 520 ms) and as long as `confirm()` runs.
- `WinnerShot` (WAAPI via `m` components or `element.animate`): net, arc, ring, fly-off, underline edge → net, mirrored
  for a right-side winner; skipped entirely under reduced motion.

- [ ] **Step 1: Failing tests** (fake timers, in-memory core): chips appear one per beat then the decision buttons;
  tap during the story shows the buttons immediately and does not confirm; Confirm → saving status → Elo "+12"-style
  values match `playerHistory` → "Play again" and "Back to league"; `confirm failure keeps the decision` (stubbed
  failing confirm → error text, buttons back, no Elo); unrated match skips Elo; reduced motion renders each phase's
  final frame with no `animate` calls; positional score "1 : 3" when the right player wins; retired outcome shows the
  reason.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; stories (reduced-motion snapshots of each phase): decision,
  saving, final, left and right winner, unrated, retired, long names at 320 px and phone landscape (two columns).
- [ ] **Step 4: Pass** unit + container sweep. **Step 5: Commit** — `feat(web): match summary as the confirmation screen (MT-7, RT-3)`

---

### Task 12: New match — settings, toss, enter result

**Files:**
- Create: `apps/web/src/features/start-match/{ui/match-settings.tsx,ui/toss-control.tsx,index.ts}`,
  `apps/web/src/features/record-result/{ui/enter-result-form.tsx,model/use-record-result.ts,index.ts}`, specs;
  `apps/web/src/catalog/stories/new-match.stories.tsx`

**Interfaces:**
- `MatchSettings({ players: { A: PlayerView; B: PlayerView }; defaults: MatchRules; onScoreLive(s: Settings): void; onEnterResult(s: Settings): void; onChangePlayer(side: Side): void })`,
  `Settings = { rules: MatchRules; rated: boolean }`; format options exactly "1 game", "Bo3", "Bo5", "Bo7"
  (`gamesToWin` 1–4); "Game to" row: 11 (default) / 21 (`legacy-21` preset).
- `TossControl({ names: { A; B }; random: RandomSource; onStart(input: { firstServer: Side; leftSide: Side }): void })`
  — tap half = server; Swap sides; Random toss uses `drawToss` and animates that many bounces (reduced motion: instant).
- `EnterResultForm({ rules: MatchRules; names; onContinue(outcome: MatchOutcome): void })` — rows of `ScoreField`s,
  auto-advance, next row while undecided, running total, `validateResult` errors (from `@edgepong/domain`) shown in
  words; one row for one game. `useRecordResult` gives the summary a `confirm()` that calls `core.matches.recordResult`
  with `confirmation: { confirmed: true }`.

- [ ] **Step 1: Failing tests:** format segment sends `gamesToWin` 1 for "1 game"; 21-point choice uses the legacy
  preset; toss with `seededRandom(1)` selects the side `drawToss` returns and calls `onStart` with it; swap sides flips
  `leftSide`; enter-result: "11 7 / 9 11 / 11 5" gives `2 : 1` and continue enabled; "11 10" shows the game rule
  message; one-game format shows one row; "23 21" accepted.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; stories for each at the viewport set, Cyrillic names, 1 game / Bo7.
- [ ] **Step 4: Pass** unit + container sweep. **Step 5: Commit** — `feat(web): new-match settings, fair toss and enter-result form (MT-1, MT-2, MT-3)`

---

### Task 13: Prototype flows in the catalog and end-to-end flow tests

**Files:**
- Create: `apps/web/src/catalog/flows/{prototype-world.ts,flows.stories.tsx}`, `e2e/catalog/flows.spec.ts`

**Interfaces:**
- `createPrototypeWorld(opts: { random: RandomSource }): Promise<{ core: AppCore; ctx: Ctx; leagueId: string; players: { me: string; igor: string; anna: string } }>`
  — `createAppCore({ store: createInMemoryStore(), clock: systemClock, ids: uuidV7Ids(random, systemClock), logger: noopLogger })`,
  `profile.setUp` "Pavel", players Igor and Anna (Cyrillic display name "Анна Кузнецова" for one of them), a league
  "Office" with all three; default rules Bo3.
- Flow story `flows/live-match`: settings → toss → scorer → summary → play again / back; `flows/enter-result`:
  settings → form → summary. Seed via `?seed=` for the toss (default 1).

- [ ] **Step 1: Failing Playwright tests** (`flows.spec.ts`, run in the container and on the host): score a Bo3 to the
  end with taps (2 × 11:0 via the halves), undo across a game boundary (11:0 → 10:0 back in game 1), open the referee
  sheet and give a time-out (button disabled after), apply an edit to "5:3", reach the summary, Back to scoring, score
  the decisive point again, tap to skip the story, Confirm → "Saving…" → Elo values visible → "Play again" leads to the
  toss; same flow with `reducedMotion: 'reduce'`; the enter-result flow with a Cyrillic name; no CSP violation and no
  console error throughout.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the world and flow stories.
- [ ] **Step 4: Pass** — `pnpm --filter @edgepong/e2e catalog -g flows` on the host and in the container; full sweep.
- [ ] **Step 5: Commit** — `feat(web): prototype flows on the in-memory app core`

---

### Task 14: Docs sync and full verification

**Files:**
- Modify: `docs/03-architecture.md` (§1 diagram `web --> core`, `web --> domain`; §5 tree: `catalog.html`,
  `src/catalog`, `shared/ui/motion`, `shared/ui/table`, `shared/api/core`, the new slices), `docs/01-stack.md` §6 versions
  as installed, `docs/06-engineering-rules.md` (catalog level row says "container-only snapshots; `pnpm --filter
  @edgepong/e2e catalog` + `e2e/scripts/catalog-in-container.sh`"), `CLAUDE.md` Commands table (row "Catalog":
  `pnpm --filter @edgepong/web catalog:dev`; tests `e2e/scripts/catalog-in-container.sh`)

- [ ] **Step 1: Update the docs** to the code as built (names, paths, versions).
- [ ] **Step 2: Full check** — `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check && pnpm depcruise && pnpm peers check && pnpm build`
  → all green; `e2e/scripts/catalog-in-container.sh` → PASS; `pnpm --filter @edgepong/web build` → "Build output check
  passed." and `ls apps/web/dist` has no `catalog*`.
- [ ] **Step 3: Browser check** with the Playwright MCP: `pnpm --filter @edgepong/web catalog:dev`, walk the live-match
  flow at phone and phone-landscape sizes, confirm the motion matches mock-ups 03, 08, 15 (screenshots in the PR).
- [ ] **Step 4: Commit** — `docs: architecture, stack and rules follow the Phase 5 design system`
