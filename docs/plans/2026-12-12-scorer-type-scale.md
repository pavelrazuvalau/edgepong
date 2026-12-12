# Scorer court type scale Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the scorer court readable from the table: names in three shared size steps with a 12-grapheme
limit, the games score as a chip on the net, the score sized by its half.

**Architecture:** All in `apps/web/src/shared/ui/table/court.tsx` (one component, its private helpers) plus one prop
passed from `widgets/scorer/ui/court-area.tsx`. Sizes are Tailwind classes over container units (`cqi`/`cqb`); no
inline styles (CSP `style-src 'self'`).

**Tech Stack:** React 19, Tailwind v4, Vitest + Testing Library, Playwright catalog suite (container).

**Spec:** `docs/specs/2026-12-12-scorer-type-scale-design.md`

## Global Constraints

- Name: one line, at most **12 graphemes** (`Intl.Segmenter`, granularity `grapheme`); longer → first 11 graphemes,
  trailing spaces trimmed, then `…`. Full name in `title` and in the half's accessible name (`Point to <full name>`).
- Name font `font-display` (Fira Sans Condensed) `font-semibold`, `truncate` as a safety net; size steps chosen by
  the longer of the two **shown** names, same class on both halves:
  `≤6: text-[length:clamp(0.875rem,min(24cqi,10cqb),6rem)]`, `≤9: text-[length:clamp(0.875rem,min(19cqi,9cqb),5rem)]`,
  `≤12: text-[length:clamp(0.875rem,min(14.5cqi,8cqb),4rem)]`.
- Score: `ScoreDigit` size `court` = `text-[length:clamp(3rem,min(88cqi,40cqb),40rem)]`; `Court` defaults to it.
- Games chip: two `aria-hidden`, `pointer-events-none` boxes at `bottom-[clamp(0.5rem,3cqb,2rem)]`, left box
  `right-1/2`, right box `left-1/2`, rendered **before** the net span so the net paints over them; text
  `text-[length:clamp(1.5rem,min(9cqi,7cqb),5rem)]`; hidden when `showGames` is false; the court root is a size
  container (`[container-type:size]`).
- No "Games N" text on the court; i18n key `table.gamesWon` removed (`table.score_*` descriptions stay).
- The marks row is always rendered (`min-h-7`), empty or not.
- Repo text in English; Conventional Commits, scope `web`; cite LV-1, LV-6.
- TDD (06 §5): every test seen failing first. The preview code in the working tree is stashed at the start and
  rebuilt test-first (it is the reference, not the result).

## Review Focus

- A name of exactly 12 graphemes must show whole, without `…` (off-by-one at the limit) — Task 1.
- A grapheme made of several code points (`e` + U+0308) at position 11 must not be split — Task 1.
- One long and one short name: both halves must use the same (smaller) step, or the court looks lopsided — Task 1.
- After a change of ends the chip's numbers must follow the halves (left number = left player) — Task 2.
- A one-game match must show no chip (`0 | 0` would be noise) — Task 2 (unit) and Task 3 (scorer).

---

### Task 0: Stash the preview

- [ ] **Step 1:** `git stash push -m scorer-type-scale-preview -- apps/web/src/shared/ui/table/court.tsx apps/web/src/shared/ui/table/score-digit.tsx apps/web/src/widgets/scorer/ui/court-area.tsx`
- [ ] **Step 2: Write the failing catalog check** in `e2e/catalog/scorer.spec.ts`, for `phone`, `phone-land`, `tv`:
  open `scorer/long-names` (a card on one side): the two names (`[title]` inside the halves) have equal
  `boundingBox().y` (±1 px) and so do the two score digits; open `scorer/ten-all`: `games-left`'s right edge equals
  `games-right`'s left edge (±0.5 px) and the `net` box's centre is within 0.5 px of that edge.
- [ ] **Step 3:** `e2e/scripts/catalog-in-container.sh scorer.spec.ts` → FAIL on the stashed (main) code: the card
  lifts one half on `phone-land`; `games-left` not found.
- [ ] **Step 4:** Commit the spec, its index row, this plan and the failing check:
  `git add docs/specs/2026-12-12-scorer-type-scale-design.md docs/specs/README.md docs/plans/README.md docs/plans/2026-12-12-scorer-type-scale.md e2e/catalog/scorer.spec.ts && git commit -m "docs(web): spec, plan and failing catalog check for the scorer court type scale (LV-1, LV-6)"`

### Task 1: Names — limit and shared size steps

**Files:**
- Modify: `apps/web/src/shared/ui/table/court.tsx`
- Test: `apps/web/src/shared/ui/table/court.spec.tsx`

**Interfaces:**
- Produces (module-private): `limitName(name: string): string`, `nameStep(left: string, right: string): string`
  (returns one of the three step classes); `Half` gets `nameClass: string`.

- [ ] **Step 1: Write the failing tests** (replace the old "truncates a 45-character name" test):

```tsx
const nameEl = (full: string) => screen.getByTitle(full);
const STEP_S = 'min(24cqi,10cqb)';
const STEP_M = 'min(19cqi,9cqb)';
const STEP_L = 'min(14.5cqi,8cqb)';

it.each([
  ['Alexandrovich-Konstantinopolsky Ivan Petrovic', 'Alexandrovi…'],
  ['Константинопольский-Преображенский', 'Константино…'],
  ['Abcdefghijkl', 'Abcdefghijkl'], // exactly 12: whole
  ['Anna Marie Smith', 'Anna Marie…'], // trailing space trimmed
  ['Abcdefghijëxyz', 'Abcdefghijë…'], // a combined grapheme is not split
])('shows %j as %j on one line, the full name in title and in the button name', (full, shown) => {
  render(<Court {...base} left={{ name: full, points: 0, gamesWon: 0 }} />);
  expect(nameEl(full)).toHaveTextContent(shown);
  expect(nameEl(full).className).toContain('truncate');
  expect(nameEl(full).className).toContain('font-display');
  expect(screen.getByRole('button', { name: `Point to ${full}` })).toBeInTheDocument();
});

it.each([
  ['Anna', 'Boris', STEP_S],
  ['Anna', 'Alexandra', STEP_M], // 9
  ['Anna', 'Konstantin', STEP_L], // 10
  ['Anna', 'Alexandrovich-Konstantinopolsky', STEP_L], // shown as 12
])('%s vs %s: both halves share the step of the longer name', (a, b, step) => {
  render(<Court {...base} left={{ name: a, points: 0, gamesWon: 0 }} right={{ name: b, points: 0, gamesWon: 0 }} />);
  expect(nameEl(a).className).toContain(step);
  expect(nameEl(b).className).toContain(step);
});
```

- [ ] **Step 2:** `pnpm --filter @edgepong/web exec vitest run src/shared/ui/table/court.spec.tsx` → FAIL (text not
  limited, no `font-display`, no step classes).
- [ ] **Step 3:** Implement `limitName`, `nameStep` and the name span per Global Constraints; keep the marks row
  always rendered; remove the two-line reserve (`h-[2lh]`, `line-clamp-2`) if present.
- [ ] **Step 4:** Same command → PASS; the rest of `court.spec.tsx` still passes.
- [ ] **Step 5:** `git commit -m "fix(web): court names on one line, 12 graphemes, size shared by both halves (LV-1)"`

### Task 2: Games chip on the net and the score sized by its half

**Files:**
- Modify: `apps/web/src/shared/ui/table/court.tsx`, `apps/web/src/shared/ui/table/score-digit.tsx`,
  `apps/web/src/shared/i18n/en.json` (remove `table.gamesWon`)
- Test: `apps/web/src/shared/ui/table/court.spec.tsx`, `apps/web/src/shared/ui/table/score-digit.spec.tsx`

**Interfaces:**
- Produces: `CourtProps.showGames?: boolean` (default `true`); `CourtProps.size` default `'court'`;
  `ScoreDigitProps['size']` gains `'court'`. Chip boxes carry `data-testid="games-left"` / `"games-right"`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('shows the games on the net, left number for the left half, hidden from assistive technology', () => {
  render(<Court {...base} />); // Anna 1 left, Boris 0 right
  const l = screen.getByTestId('games-left');
  const r = screen.getByTestId('games-right');
  expect([l.textContent, r.textContent]).toEqual(['1', '0']);
  for (const box of [l, r]) {
    expect(box).toHaveAttribute('aria-hidden', 'true');
    expect(box.className).toContain('pointer-events-none');
  }
  expect(l.className).toContain('right-1/2');
  expect(r.className).toContain('left-1/2');
  expect(screen.queryByText(/Games \d/)).toBeNull();
});

it('the chip follows the halves after a change of ends', () => {
  const { rerender } = render(<Court {...base} />);
  rerender(<Court {...base} left={base.right} right={base.left} swapKey={1} />);
  expect([screen.getByTestId('games-left').textContent, screen.getByTestId('games-right').textContent]).toEqual(['0', '1']);
});

it('draws no chip when showGames is false', () => {
  render(<Court {...base} showGames={false} />);
  expect(screen.queryByTestId('games-left')).toBeNull();
});

it('the net is painted over the chip (it is the divider)', () => {
  render(<Court {...base} />);
  const net = screen.getByTestId('net');
  expect(screen.getByTestId('games-right').compareDocumentPosition(net) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
```

  In `score-digit.spec.tsx` add `size="court"` → class contains `min(88cqi,40cqb)`.
- [ ] **Step 2:** Run both spec files → FAIL (no chip, "Games 1" present, no `net` test id, no `court` size).
- [ ] **Step 3:** Implement `GamesChip` (private) and `showGames`; give the net span `data-testid="net"`; court root
  gets `[container-type:size]`; drop the "Games N" span; add `court` to `ScoreDigit`'s `SIZE`; remove
  `table.gamesWon` from `en.json`.
- [ ] **Step 4:** Both spec files → PASS; `pnpm --filter @edgepong/web test` → PASS.
- [ ] **Step 5:** `git commit -m "fix(web): games won as a chip on the net, score sized by its half (LV-1, LV-6)"`

### Task 3: Scorer wiring, catalog, docs

**Files:**
- Modify: `apps/web/src/widgets/scorer/ui/court-area.tsx` (pass `showGames={state.rules.gamesToWin > 1}`, drop the
  `size` line and the now-unused `remote` prop), `apps/web/src/widgets/scorer/ui/live-scorer.tsx` (stop passing
  `remote` to `CourtArea`), `apps/web/src/catalog/stories/table/court.stories.tsx`,
  `apps/web/src/catalog/stories/screens/scorer.stories.tsx`,
  `docs/05-live-scoring.md` (Scorer UI paragraph)
- Test: `apps/web/src/widgets/scorer/ui/scorer-ends.spec.tsx` (and Task 0's catalog check)

- [ ] **Step 1: Write the failing tests**
  - `scorer-ends.spec.tsx`: `it('a one-game match shows no games chip; a best of 3 shows it')` — `await scorer(BO1_11)`
    → `queryByTestId('games-left')` is null; unmount; `await scorer()` (default Bo3) → `getByTestId('games-left')`
    has text `0`.
  - New stories: `court/one-game` (`showGames: false`) and `scorer/one-game` (rules `{ ...BO3, gamesToWin: 1 }`,
    score 4 : 3).
- [ ] **Step 2:** `pnpm --filter @edgepong/web exec vitest run src/widgets/scorer/ui/scorer-ends.spec.tsx` → FAIL
  (chip shown for Bo1). The catalog check from Task 0 is re-run in Step 5.
- [ ] **Step 3:** Implement the wiring; add the two stories; in `05-live-scoring` add to the Scorer UI paragraph:
  "Each half shows the player's name on one line (at most 12 characters, the same size on both halves) and the
  points; the games won sit in one chip on the net (left number = left player), not shown in a one-game match."
- [ ] **Step 4:** `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check && pnpm depcruise` → all pass.
- [ ] **Step 5:** `e2e/scripts/catalog-in-container.sh --update-snapshots`, then `e2e/scripts/catalog-in-container.sh`
  → all pass, Task 0's check included; review the changed `__screenshots__` (court, scorer, summary unaffected).
- [ ] **Step 6:** `git commit -m "fix(web): scorer hides the games chip in a one-game match; catalog and docs (LV-1, LV-6)"`
  (snapshots in the same commit).

### Task 4: PR

- [ ] `git stash drop` the preview once Tasks 1–3 are green; push `fix/scorer-type-scale`, open the PR (summary,
  before/after screenshots phone + TV, spec link), run the PR gate from CLAUDE.md (`/code-review high <PR#>`,
  silent-failure-hunter, comment-analyzer), triage, CI green, merge only with the owner's OK.
