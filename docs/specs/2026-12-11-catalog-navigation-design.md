# Catalog navigation — design (addendum to the Phase 5 design system)

Date: 2026-12-11. Status: approved by the owner. Extends `docs/specs/2026-12-10-design-system-design.md` §10 (Catalog), which left
"the catalog's story format and navigation" to the builder. Requirement context: Phase 5 roadmap (design system and
catalog), PL-3 (i18n), 06 §5 (tests).

## Intent

The owner opened the catalog and got lost: one long index of ~70 stories, each a row of a title, an id and seven
viewport links, nothing rendered. The catalog must let the owner **see the whole system at a glance and find the
component, token or group needed for the work at hand within seconds**, while every entry stays its own module file
for easy editing.

## Goals

- A left tree of **groups → items** (tokens, components, screens, flows) with search.
- Choosing any item opens the **page of its whole group** and scrolls to that item.
- A home page that maps the whole system (every group with its items).
- One file per item, picked up automatically; no hand-maintained registry list.

## Non-goals

- Storybook or any new catalog tooling (rejected in the Phase 5 spec, option B).
- Controls/knobs, prop tables, MDX docs.
- Changing story ids, the single-story view, snapshots or the Playwright sweep.

## Anti-goals

- Anything that breaks the production CSP (`frame-ancestors 'none'` rules out iframes; no `<style>`, no inline styles).
- Catalog code reaching the production build.
- A navigation that needs the owner to know an id or a file name to find something.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A | One long page ("kitchen sink", as Radix Themes `apps/playground/app/(themeable)/sink`) + sticky tree | whole system on one page; heavy page; screens only as cards |
| **B ✔** | Tree + one page per **group**; choosing an item scrolls to it (owner's refinement of a Storybook-like layout) | glance within a group, light pages, deep links per item; whole-system glance comes from the home map |
| C | Static previews from snapshot PNGs | stale until re-baselined, 11 MB in the catalog build — dropped |

Owner chose **B with the group page**: "selecting a token, colour, component, style — anything — selects its group and
scrolls to the chosen option". Prior art looked at: Radix Themes kitchen sink (one module per component, one page
importing them), Storybook / Ladle (tree from `Group/Component/Story` names, search), React Cosmos (tree mirrors
fixture files), GOV.UK and Primer (top level: foundations / components / patterns).

## Design

### Navigation and URLs

- `?group=<group-slug>#<item-slug>` — group page scrolled to the item; back/forward work; shareable.
- `?story=<id>[&frame=<viewport>]` — unchanged single-story view (Playwright and snapshots depend on it).
- No parameters — **home: system map**: every group as a heading with its items as links (counts of states), plus the
  viewport presets legend.
- Unknown group or item → the home map with a short "not found" banner (no blank page).

### Tree (left; on phones a collapsible menu above the content) — builder's call on the exact widget

- Groups in a fixed order (config), collapsible; the current group expanded.
- Search box (`/` focuses it): filters items by title, group and id as you type; Enter opens the first match; Escape
  clears. Empty result says so.
- The item in view is highlighted while scrolling (IntersectionObserver); clicking an item updates the URL hash.
- Keyboard: tree items are links (Tab order), focus visible, 48 px targets.

### Group page

- Group title, then one **section per item**: heading with an anchor (`id` = item slug), optional one-line
  description, then **all its states side by side** (wrapping grid), each with a caption, on its surface (page or
  table blue).
- One **"Open ▾"** control per state (native popover menu): "Alone", then each viewport preset → `?story=…&frame=…`.
  Replaces the seven text links.
- **Screen-level items** (layout depends on the real viewport: scorer, summary, new match steps, flows) are flagged
  `layout: 'screen'` and shown as a **card** (title, description, Open buttons per viewport), not rendered inline.

### Files and registration

- One file per item: `src/catalog/stories/<group>/<item>.stories.tsx`, exporting the item meta (`title`,
  optional `description`, `layout`) and its stories. Shared helpers of a group live beside them (non-`.stories` files).
- `src/catalog/registry.ts` collects files with `import.meta.glob('./stories/**/*.stories.tsx', { eager: true })`;
  group = folder, item = file; order of groups from `src/catalog/groups.ts` (title, slug, order); items in a group
  sorted by an optional `order` then title.
- Story ids stay exactly as today (explicit `id` per story), so snapshot names do not change; registry keeps the id
  format and duplicate-id checks and `window.__CATALOG__`.
- Proposed groups: Foundations (colours, type, spacing, motion), Controls, Structure, Overlays, Table, Screens
  (scorer, summary, new match), Flows.

### Tests

- Unit (Vitest): registry builds groups/items from a glob map, orders them, rejects duplicate ids and files outside a
  known group; search filter.
- Catalog e2e (Playwright): click a tree item → its group page, URL hash set, item heading in view; deep link
  `?group=…#…` scrolls on load; search filters and Enter opens; home map lists every group; unknown group shows the
  banner; axe + CSP + no-overflow on the home map and on every group page at phone and desktop (the existing per-story
  sweep is unchanged).
- Story id list before/after the move must be identical (a test compares it to a committed list or to the snapshot
  file names).

## Constraints

Production CSP, no style injection, Motion rules, 48 px targets, WCAG 2.2 AA, English-only repo text, i18n not
required for the catalog chrome (dev tool, not product UI — builder's call, stated here), catalog never in `dist/`.

## Left to the builder

Exact tree widget, styling of cards and the Open menu, the item meta type name, slug rules, how the phone menu opens.

## Sequencing

Built after the Phase 5 final fix wave (it touches story files) and before the Phase 5 PR, on `feat/design`; docs
(03 §5 catalog tree, 06 catalog row) updated in the same commit.
