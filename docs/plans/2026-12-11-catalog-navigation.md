# Catalog navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the catalog's flat link index with a left tree of groups → items, one page per group that scrolls
to the chosen item, a home map of the whole system, and one auto-registered file per item.

**Architecture:** Pure catalog model (build from a glob map, search, route parsing) in `src/catalog/model/`; story
files move to `src/catalog/stories/<group>/<item>.stories.tsx` and are collected with `import.meta.glob`; the shell
(`src/catalog/shell/`) renders the tree, the home map and group pages with plain links (`?group=…#…`, full page
loads, native hash scrolling within a page). The single-story view `?story=<id>[&frame=…]` is untouched.

**Tech Stack:** React 19, Vite 8 (`import.meta.glob`), Tailwind 4, Vitest, Playwright (catalog config), axe.

**Spec:** `docs/specs/2026-12-11-catalog-navigation-design.md` (addendum to
`docs/specs/2026-12-10-design-system-design.md` §10).

**Sequencing:** starts after the Phase 5 final fix wave (parts A and B) is committed; it moves the story files those
parts edit. Branch `feat/design`.

## Global Constraints

- Story ids stay exactly as they are; `?story=<id>[&frame=<viewport>]` and `StoryView` behave as today; no snapshot
  file is renamed or re-baselined by this plan.
- Production CSP from `apps/server/src/platform/http/security-headers.ts` (`frame-ancestors 'none'` — no iframes;
  no `<style>`, no inline `style=`; JS styling only via the CSSOM).
- Catalog code never reaches `apps/web/dist` (`scripts/check-build-output.mjs` stays green).
- Touch targets ≥ 48 × 48 px; WCAG 2.2 AA; focus visible.
- Catalog chrome text is plain English, not i18n keys (dev tool; spec "Constraints"); repository text English only
  (06 §4).
- Nothing in `src/` outside `src/catalog` imports `src/catalog` (depcruise).
- TDD, deterministic tests, Playwright `retries: 0` (06 §5). One component per file.
- Groups and order: `foundations` Foundations, `controls` Controls, `structure` Structure, `overlays` Overlays,
  `table` Table, `screens` Screens, `flows` Flows.

## Review Focus

1. A story that opens a modal, a popover or locks scroll on mount (`overlays/*-open`, `structure/top-bar-open-*`,
   sheets) rendered inline would cover the group page — such stories are `layout: 'screen'`; test: after loading each
   group page there is no open `dialog`, no `:popover-open` and the page scrolls (Task 3).
2. Many stories on one page share DOM ids or landmarks (duplicate `id`, several `<main>`) — axe on every group page
   must pass; inline stories render inside a `<section>`, never a `<main>` (Task 3).
3. A deep link `?group=screens#summary` loads before async content and fonts — the item heading must end up in view
   (scroll after render and `document.fonts.ready`) (Task 3).
4. Search with mixed case, surrounding spaces, Cyrillic keywords, or no match — case-insensitive trimmed match;
   "No items match" message; Enter with no match does nothing (Tasks 1, 4).
5. A story added without snapshots, or a snapshot left after its story was renamed — the id/snapshot parity test
   fails with the list of orphans (Task 2).

---

### Task 1: Catalog model — build, search, route

**Files:**
- Create: `apps/web/src/catalog/model/types.ts`, `model/groups.ts`, `model/build-catalog.ts`,
  `model/search-catalog.ts`, `model/parse-route.ts`, and a spec beside each of the last three.
- Modify: `apps/web/src/catalog/story.ts` (drop `group`, add `layout`)

**Interfaces:**
- Produces:
  - `Story = { id: string; title: string; surface: 'page' | 'table'; layout?: 'inline' | 'screen'; render: () => ReactNode }`
    (`layout` defaults to `'inline'`).
  - `CatalogItem = { title: string; description?: string; keywords?: readonly string[]; order?: number; stories: readonly Story[] }`
    — what every `*.stories.tsx` exports as `export const item`.
  - `GroupDef = { slug: string; title: string }`; `GROUPS: readonly GroupDef[]` in the order of Global Constraints.
  - `ResolvedItem = CatalogItem & { slug: string; group: GroupDef }`; `Catalog = { groups: readonly { def: GroupDef; items: readonly ResolvedItem[] }[]; stories: readonly Story[] }`.
  - `buildCatalog(modules: Record<string, { item: CatalogItem }>, groups: readonly GroupDef[]): Catalog`
    — key `./stories/<group>/<item>.stories.tsx`; group = folder, item slug = file name without `.stories.tsx`;
    items sorted by `order` (missing = after all ordered) then `title`; groups in `groups` order, empty groups dropped.
  - `searchCatalog(catalog: Catalog, query: string): ResolvedItem[]` — trimmed, case-insensitive substring over item
    title, group title, keywords, story ids and story titles; empty query → every item in catalog order.
  - `parseRoute(search: string, hash: string, catalog: Catalog): Route` with
    `Route = { kind: 'home'; notFound?: string } | { kind: 'group'; group: GroupDef; itemSlug?: string } | { kind: 'story'; id: string; frame?: string }`.

- [ ] **Step 1: Failing tests** — `build-catalog.spec.ts`: two groups from a fake module map come out in `GROUPS`
  order with items sorted (`order: 1` before unordered, then by title); throws `catalog: "./stories/x/a.stories.tsx" is not in a known group`
  for an unknown folder; throws for a nested path `./stories/controls/a/b.stories.tsx`; throws
  `catalog: duplicate story id "controls/page"`; throws `catalog: story id "Bad Id" is not <group>/<name>` (keep the
  current regex from `registry.ts`); `stories` lists every story once in catalog order.
  `search-catalog.spec.ts`: `'  STEPPER '` finds the item whose keywords include `Stepper`; a Cyrillic keyword
  `'Анна'` matches; `'zzz'` → `[]`; `''` → all items. `parse-route.spec.ts`: `?story=controls/page&frame=phone` →
  story route; `?group=controls` + `#segmented` → group with `itemSlug: 'segmented'`; `?group=nope` → home with
  `notFound: 'nope'`; `?group=controls#nope` → home with `notFound: 'controls#nope'`; no params → home.
- [ ] **Step 2: Run** `pnpm --filter @edgepong/web test -- src/catalog/model` → FAIL (modules missing).
- [ ] **Step 3: Implement** the types and the three functions (pure, no DOM).
- [ ] **Step 4: Run** → PASS; `pnpm --filter @edgepong/web typecheck` fails only where `Story.group` is still used
  (fixed in Task 2 — do not commit a red typecheck: keep `group?: string` optional in this task and remove it in Task 2).
- [ ] **Step 5: Commit** `feat(web): catalog model — groups, items, search and routes`

### Task 2: One file per item, glob registry, id/snapshot parity

**Files:**
- Move/split: every `apps/web/src/catalog/stories/*.stories.tsx` and `src/catalog/flows/flows.stories.tsx` into
  `src/catalog/stories/<group>/<item>.stories.tsx`; shared helpers of a group into `stories/<group>/<name>.ts(x)`
  (not `.stories`); flow building blocks stay in `src/catalog/flows/`.
- Modify: `apps/web/src/catalog/registry.ts`, `src/catalog/story.ts`, `src/catalog/main.tsx`, `src/catalog/catalog-index.tsx`
  (temporary: list from the new catalog until Task 3 replaces it)
- Create: `e2e/catalog/ids.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`buildCatalog`, `GROUPS`, `CatalogItem`, `Story`).
- Produces: `catalog(): Catalog` (built once from `import.meta.glob<{ item: CatalogItem }>('./stories/*/*.stories.tsx', { eager: true })`),
  `allStories(): readonly Story[]`, `findStory(id: string): Story | undefined` in `registry.ts`;
  `window.__CATALOG__ = { ids }` unchanged.

Item map (ids unchanged; item slug ← file name):

| Group | Items (file) ← story ids |
|---|---|
| foundations | `colours` ← foundations/colours; `type` ← foundations/type; `space-radius` ← foundations/space-radius; `motion` ← foundations/motion |
| controls | `controls` ← controls/page, controls/table, controls/focus-page, controls/focus-table, controls/long-word — keywords: Button, Icon button, Score field, Search field, Segmented control, Stepper, Switch, Text field |
| structure | `list-view` ← structure/list-*; `top-bar` ← structure/top-bar, structure/top-bar-open-3, -open-12 (open ones `screen`); `app-frame` ← structure/app-frame (`screen`); `parts` ← structure/parts — keywords: Badge, Delta, Section header, Banner |
| overlays | `sheet`, `dialog`, `popover` ← overlays/<name>[-open] (all `screen`) |
| table | `court`, `score-digit`, `game-chips`, `game-end-overlay`, `saving-ball` ← ids with that prefix |
| screens | `scorer`, `summary`, `new-match-settings`, `new-match-toss`, `new-match-enter-result` ← scorer/*, summary/*, new-match/settings*, new-match/toss*, new-match/enter-result* (all `screen`) |
| flows | `live-match`, `enter-result` ← flows/live-match, flows/enter-result (`screen`) |

Stories added by the fix wave go to the item their id prefix names (e.g. a new `scorer/*` → `screens/scorer`).

- [ ] **Step 1: Failing test** `e2e/catalog/ids.spec.ts` "every story has its snapshots and every snapshot has a
  story": reads `__CATALOG__.ids` (helper `storyIds`) and the files in `e2e/catalog/__screenshots__`; expected names
  `${id.replaceAll('/', '-')}--${viewport.name}.png` for each of the 7 viewports in `e2e/catalog/viewports.ts`; fails
  listing missing and orphan files. Run on the host before the move: PASS (it is a guard). Then make it fail for the
  right reason by temporarily renaming one story id → FAIL naming the orphan and the missing files; restore.
- [ ] **Step 2: Move** the stories per the table; replace `registerStories` with the glob-built catalog; remove
  `Story.group`. Record the id list before the move (`node -e` over `__CATALOG__` or the ids test output) and after.
- [ ] **Step 3: Run** `pnpm --filter @edgepong/web typecheck lint test depcruise`, `catalog:build`, host
  `pnpm --filter @edgepong/e2e test:catalog`, and the container sweep (`e2e/scripts/catalog-in-container.sh`) →
  PASS with **zero snapshot changes** (`git status e2e/catalog/__screenshots__` clean); id lists identical.
- [ ] **Step 4: Commit** `refactor(web): one catalog file per item, collected by import.meta.glob`

### Task 3: Home map, group pages, Open menu, deep links

**Files:**
- Create: `apps/web/src/catalog/shell/{catalog-shell.tsx,home-map.tsx,group-page.tsx,item-section.tsx,story-tile.tsx,screen-card.tsx,open-menu.tsx,use-scroll-to-hash.ts}`, specs for `item-section`, `open-menu`, `use-scroll-to-hash`
- Modify: `apps/web/src/catalog/catalog-app.tsx` (route via `parseRoute`), delete `catalog-index.tsx`
- Create: `e2e/catalog/navigation.spec.ts`
- Modify: `docs/03-architecture.md` §5 catalog tree; `docs/06-engineering-rules.md` catalog row ("add a story: a file
  `src/catalog/stories/<group>/<item>.stories.tsx` exporting `item`")

**Interfaces:**
- Consumes: Task 1 `parseRoute`, `Route`; Task 2 `catalog()`; `VIEWPORTS`; `StoryView` (unchanged, story route).
- Produces: `CatalogShell({ catalog, current?: { groupSlug: string }, children })` — layout with a left column slot
  filled by Task 4 (`nav` prop: `ReactNode`); `GroupPage({ group, items })`; `HomeMap({ catalog, notFound? })`;
  `OpenMenu({ storyId })`; `useScrollToHash(ready: boolean): void`.

Behaviour: home map = each group as `<h2>` linking to `?group=<slug>`, its items as links `?group=<slug>#<item>` with
the state count; `notFound` shows a Banner "Nothing called “…” in the catalog". Group page = `<h1>` group title, a
`<section id={item.slug} aria-labelledby>` per item with `<h2>`, description, then a wrapping grid: inline stories as
`StoryTile` (caption = story title, surface background, the story rendered inside a `<div>`, plus `OpenMenu`),
screen stories as `ScreenCard` (title + `OpenMenu`). `OpenMenu` = a button "Open" + native popover (`shared/ui`
`Popover`) with links "Alone" (`?story=id`) and one per viewport (`?story=id&frame=<name>`, label `phone 390 × 844`).
`useScrollToHash` scrolls the element named by `location.hash` into view once `ready` and `document.fonts.ready`
resolve, and moves focus to its heading (`tabIndex=-1`). `document.title` = `<Group> · EdgePong catalog`.

- [ ] **Step 1: Failing tests** — unit: `OpenMenu` renders "Alone" + 7 viewport links with the exact hrefs;
  `ItemSection` renders screen stories as cards (no story render called) and inline ones rendered. e2e
  `navigation.spec.ts`: home lists all 7 groups and every item; clicking an item link opens `?group=…#…` with the item
  heading in the viewport; deep link `?group=screens#summary` loads with that heading in view; `?group=nope` shows the
  banner; on every group page at `phone` and `desktop`: axe has no violations, no CSP violation, no horizontal
  overflow, no open `dialog` and no `:popover-open` element after load (Review Focus 1–3).
- [ ] **Step 2: Run** unit + `pnpm --filter @edgepong/e2e test:catalog -g navigation` → FAIL.
- [ ] **Step 3: Implement**; reuse `shared/ui` (`Banner`, `Popover`, `Button`); no inline styles.
- [ ] **Step 4: Run** → PASS; also the full host catalog suite and `ids.spec.ts`; the story sweep is unchanged.
- [ ] **Step 5: Commit** `feat(web): catalog home map and group pages with deep links`

### Task 4: Tree, search, scroll spy, phone menu

**Files:**
- Create: `apps/web/src/catalog/shell/{catalog-tree.tsx,tree-search.tsx,use-scroll-spy.ts,use-slash-focus.ts}`, specs
- Modify: `apps/web/src/catalog/shell/catalog-shell.tsx`; `e2e/catalog/navigation.spec.ts`

**Interfaces:**
- Consumes: Task 1 `searchCatalog`; Task 3 `CatalogShell` (`nav` slot), item section ids = item slugs.
- Produces: `CatalogTree({ catalog, current?: { groupSlug: string; itemSlug?: string } })`,
  `useScrollSpy(ids: readonly string[]): string | undefined`, `useSlashFocus(ref: RefObject<HTMLInputElement>)`.

Behaviour: groups as collapsible `<details>` (current one open), items as links (`aria-current="location"` on the item
in view, from `useScrollSpy` via IntersectionObserver); `TreeSearch` (shared/ui `SearchField`, label "Search the
catalog") filters the tree as you type with `searchCatalog`, shows "No items match" when empty, Enter opens the first
match, Escape clears; `/` focuses it unless focus is in a text input. Below 820 px wide the tree sits in a
`<details>` "Menu" above the content (CSS media/container query); from 820 px it is a sticky left column.

- [ ] **Step 1: Failing tests** — unit: tree filters to the matching item for `' stepper '`; "No items match" for
  `'zzz'`; Enter with no match does not navigate; `/` focuses the search unless an input has focus;
  `useScrollSpy` returns the id reported visible by a fake IntersectionObserver. e2e: on `?group=table`, scrolling to
  `saving-ball` marks its tree link `aria-current="location"`; typing `stepper` + Enter lands on
  `?group=controls#controls`; at `phone` the "Menu" disclosure opens the tree and links work; axe/overflow on the
  open menu.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** unit, host catalog suite, container sweep
  (no snapshot changes), `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check && pnpm depcruise && pnpm build`
  → PASS; "Build output check passed."
- [ ] **Step 5: Commit** `feat(web): catalog tree with search and scroll spy`
