# Phase 5 — design: visual language, design system, key flows, thin prototype (design)

- **Date:** 2026-12-10 · **Phase:** 5 of the roadmap ([02-prd §7](../02-prd.md#7-implementation-roadmap))
- **Relies on:** [ADR-0004](../adr/0004-react-pwa-capacitor.md) (React + Vite PWA, FSD, `display.html` as a separate
  light entry), [ADR-0011](../adr/0011-local-mode-and-shared-app-core.md) (local mode; the app core is ready),
  [01-stack §3.1](../01-stack.md) (Tailwind + shadcn/ui; the Radix `<style>` caveat decided here),
  [04-auth §threats](../04-auth.md) (the CSP, unchanged), [05-live-scoring](../05-live-scoring.md) (events the scorer
  emits), [03 §5](../03-architecture.md) (client layout), the Phase 4a/4b app-core specs (the use cases the screens call).
- **Requirements:** PL-1 (responsive phone / tablet / TV), PL-3 (i18n, English only), MT-1, MT-2, MT-3, MT-7, RT-3,
  LV-1, LV-2, LV-5, LV-6, LV-9, LM-1, LM-4, LM-5, TR-3…TR-7 (as screens), and the new **LM-7** (§9).
- **Mock-ups:** the approved screens are kept in [`docs/design/mockups/`](../design/mockups/) (§10). They are the
  visual reference for this spec; where a mock-up and this text disagree, this text wins.
- **New ADR:** ADR-0013 — client UI: strict style CSP with native dialogs, Motion for client animations (§3).

## 1. Intent

Before the local client (Phase 6) is built, the owner wants to **see and feel the app**: what every screen of the
local pilot looks like, how it moves, and which components it is made of. The core already answers every question
the screens ask (players, leagues, live and after-the-fact matches, Elo, tournaments, export/import), so the design
is grounded in real operations, not guesses.

Phase 5 produces: the visual language and motion system, the screen map and the key flows (decided screen by screen
with the owner in clickable mock-ups), the design system in code (tokens and components in `apps/web/src/shared/ui`)
with a **catalog** to look at, show and test it, and a **thin prototype** — the live scorer and the match summary —
running on the real application core.

**Success:** the catalog shows every foundation component in every state, in light pages and on the dark "table"
surfaces, at phone / tablet / TV widths; the prototype scores a whole match on the in-memory core (points, undo,
referee sheet, edit form, change of ends, game end, match end with the summary sequence), with reduced motion and
tap-to-skip working; Playwright checks the catalog for visual regressions, accessibility and CSP violations; the living
docs carry the decisions.

### Goals

- Visual language "Table" (§4) as tokens; a motion system (§5) as tokens plus a small set of helpers.
- Screen map and navigation for the local pilot (§6), each pilot screen specified (§7), the display page (§8) and its
  data contract (§9).
- Foundation components and the scorer-family components in `shared/ui` / widgets (§11).
- A catalog entry outside the app (§10), tested (§12).
- The prototype (§13): scorer + summary + new-match setup on the in-memory app core.
- Decisions recorded in the living docs (§14).

### Non-goals

- The local client itself: routing, IndexedDB wiring, persistence of "last league", export/import screens working end
  to end, the APK (Phase 6).
- The scoreboard page and its channel (designed here, built in Phase 6 with LM-7).
- Online screens (join, invites, devices, recovery, notifications, disputes, public pages): only marked on the map.
- The Elo chart, the bracket canvas, the group table and the first-run rally as working components: specified here,
  built in Phase 6 (see §11 for the line).
- A full dark mode for the whole app (the table surfaces are dark already; light pages stay light in the MVP).
- OBS overlays and other display formats (a future phase; §8 keeps the scoreboard a self-contained block).

### Anti-goals (a failure even if it "works")

- A design that looks like a generic template (cards with soft grey shadows, an accent on everything) instead of the
  table.
- Motion that makes a person wait: every sequence can be skipped by a tap, and reduced motion shows the final frame.
- A component that needs `style-src 'unsafe-inline'` or a nonce: the CSP stays exactly as in 04-auth.
- A catalog or prototype code path that ends up in the production bundle, the Docker image or the APK.
- A UI rule that the core already decides (who serves, end of game, change of ends, card penalties) recomputed in the
  client: the client renders the folded match state.

## 2. How the design was decided

Screens were decided one at a time with the owner in a browser companion (mock-ups 01–12, §10). Choices made there:

| Topic | Options shown | Chosen |
|---|---|---|
| Navigation | A: league list → inside a league; **B: league switcher on top + tabs**; C: action-first home | **B** |
| Visual direction | **A "Table"** (table blue, white lines, orange ball); B "Flip scoreboard"; C "Rubber" red/black | **A** |
| Referee controls | bottom sheet over the table / a separate screen | **bottom sheet** ("we are still in the game") |
| Point reasons on the panel | keep / drop | **drop** — the ITTF scoresheet records only points, time-outs and cards; existing electronic scoreboards have only "point left / right / back" |
| Winner moment | 1 orange underline; 2 ball lands by the name; A straight smash; **B over the net**; C racket | **B** (1 kept as the fallback) |
| Summary reveal | all at once / **in beats** | **in beats**: games one by one → winner shot → Elo as its own beat → actions |
| Scoreboard layout | **broadcast rows** | rows; names do not swap on a change of ends |
| New match | one screen / **opponent first, then settings** | opponent picker → settings → sides & serve / enter result |
| Toss | manual / **manual or random** | both; random is fair (§7.4) |
| Formats | Bo3/5/7 / **with "1 game"** | 1 game, Bo3, Bo5, Bo7 (the core supports `gamesToWin` 1…4) |
| Bracket on a phone | squeeze / **pan & zoom canvas** | canvas |
| Elo chart | static / **animated** | animated draw-in and growth |
| First-run animation | triangle loop / **endless rally with simple physics** | rally, no bounce mark (the shadow shows it) |
| When a match is saved | **A: the summary is the confirmation screen**; B: save at once, confirm later (core change); C: confirm before the match | **A** — the core requires the MT-7 confirmation on the batch that ends the match; the match is saved by **Confirm result**, Elo is shown after the save |
| Type (Saira has no Cyrillic) | A: Saira Condensed digits + Exo 2; **B: Fira Sans Condensed + Fira Sans**; C: Oswald + Onest | **B** |

## 3. Approaches (decided)

**Where the design system lives** — chosen by the owner: **A**, on the condition that it serves automated tests and
stays out of the app.

| | Option | Outcome |
|---|---|---|
| **A** ✔ | approved mock-ups kept in `docs/design/`; tokens and components in code; a **catalog** as a separate Vite entry (`catalog.html`), never in the production build | code is the source of truth; the catalog is the place to look, show and test (visual, a11y, CSP); no new tooling |
| B | mock-ups + Storybook | richer docs and add-ons, but a heavy second build and dependency set for one developer |
| C | code only | loses the mock-ups the owner asked to keep |

**Animation technology** — chosen by the owner: **B, the Motion library, in the client only**.

| | Option | Outcome |
|---|---|---|
| A | native CSS + Web Animations API + View Transitions, own helpers | zero dependencies, but springs, layout (FLIP) animations and presence are ours to build and tune |
| **B** ✔ | **Motion** (`motion`, formerly framer-motion) in the React client | springs, layout and presence animations out of the box, less trial and error; ~30–40 kB in the client bundle only |

The display page (`display.html`) stays free of React and of Motion: its few animations (digit pop, serve ball,
game-end banner, the winner shot) use the Web Animations API directly.

Motion and the CSP: Motion animates through the CSSOM (`element.style`) and WAAPI, which `style-src 'self'` allows.
The one place that injects a `<style>` element is `AnimatePresence mode="popLayout"` (`PopChild`); **it is not used**
(lint rule, §12, and the catalog CSP test catches a violation).

**The Radix `<style>` caveat** (01-stack §3.1) — chosen by the owner: **A**.

| | Option | Outcome |
|---|---|---|
| **A** ✔ | sheets, dialogs and popovers on the native `<dialog>` element and the Popover API; Radix primitives only where they inject no `<style>` | the CSP stays strict; the native dialog brings focus trap, `Escape`, the backdrop and inertness of the page |
| B | `style-src 'self' 'unsafe-inline'` | any shadcn component as is, but the CSP is weakened |
| C | a per-response nonce | strict CSP with full Radix, but an offline PWA serves a cached `index.html`, so the nonce goes stale |

Both decisions go into ADR-0013 and 01-stack §3.1 / §6 (§14).

## 4. Visual language "Table"

**Idea.** The app is the table tennis table. Table screens (scorer, toss, summary, display, first run) are the table
itself, seen from the side of the net: a deep blue surface, white lines, the centre line as the net. Everything else
is a calm light page around it. The orange ball is the only accent: it marks the server, the primary action and the
winner.

### 4.1 Colour tokens

| Token | Value | Role |
|---|---|---|
| `table-deep` | `#16375F` | dark surfaces: scorer, toss, summary, display, first run; top bars |
| `table` | `#1F4E8C` | the playing surface (court halves), selected states, links, chart line |
| `line` | `#F5F7FA` | lines and text on table surfaces; sheets |
| `ball` | `#FF8A1F` | the one accent: serve marker, primary action, winner marks, "advances" mark |
| `on-ball` | `#1A1205` | text on `ball` |
| `page` | `#E8EEF6` | light page background |
| `ink` | `#13243A` | text on light pages |
| `rule` | `#CBD6E4` | separators and outlines on light pages |
| `up` / `down` | `#1B7F4B` / `#B4372B` on light; `#7CDB9F` / `#FF9C8F` on dark | rating Δ |
| `card-yellow` / `card-red` | `#F2C300` / `#D32F2F` | card marks |

Rules: `ball` is never decorative and never used for two different meanings on one screen next to each other; text
contrast meets WCAG 2.2 AA (4.5:1 text, 3:1 large text and UI parts) — checked by axe in the catalog (§12); the
up/down colours are never the only signal (▲/▼ and the sign carry it too).

### 4.2 Type

- **Numerals and display text:** a condensed sports grotesque, tabular figures (scores, Elo, ranks, big names).
- **Text:** its regular-width companion.
- **Fira Sans Condensed** (numerals, display, names on table surfaces) + **Fira Sans** (text), OFL, full Latin and
  Cyrillic (player names may be Cyrillic). The mock-ups before 15 used Saira, which has no Cyrillic; the owner chose
  Fira instead. Fonts are self-hosted (`@fontsource/fira-sans`, `@fontsource/fira-sans-condensed`, woff2, latin +
  cyrillic subsets), never loaded from a CDN (offline, CSP `default-src 'self'`).
- Scale (rem at 16 px): 0.6875 (caption) · 0.75 · 0.875 (body) · 1 · 1.25 · 1.75 · 2.5 · 4.5 · 6 (score digits on a
  phone) · TV sizes in `vmin` (§8). Sentence case everywhere; no all-caps labels.

### 4.3 Space, shape, depth

- 4 px spacing grid; touch targets ≥ 48 × 48 px (score halves are far larger).
- Radii: 4 px for controls and the table, 6 px for list cards, 14 px for the top of sheets; no single radius for
  everything.
- No drop shadows on light pages (separators and outlines carry structure); sheets and dialogs sit on a dimmed
  backdrop.
- Table geometry is a motif with meaning, not decoration: the centre line always means the net, halves always mean the
  two sides.

### 4.4 Layout

- Phone first; tablet and desktop: tabs become a side rail, content max width 720 px, the scorer turns into the remote
  layout (§7.2); TV: the display page only. Details and content extremes: §4.5.
- Content is left-aligned on light pages; table screens are symmetric around the net.

### 4.5 Responsiveness and content extremes (owner requirement)

Every screen and component is designed and tested for the sizes it runs on and for the amount of content it can get,
not only for the mock-up's typical data.

**Viewports** (catalog presets and test matrix): small phone 320 × 640, phone 390 × 844, phone landscape 844 × 390,
tablet portrait 820 × 1180, tablet landscape 1180 × 820, desktop 1280 × 800, TV 1920 × 1080 (display page; the app at
TV size simply uses the desktop layout). Layout switches on container/viewport width, never on device type.

| Surface | Phone portrait | Phone landscape | Tablet / desktop |
|---|---|---|---|
| Navigation | top bar + bottom tabs | top bar + bottom tabs (compact) | side rail; content max 720 px |
| Scorer | halves side by side, controls at the bottom | the table fills the screen, controls in a side strip (the remote layout, compact) | remote layout: table + referee column |
| Summary, toss, first run | single column | two columns (story left, actions right) | centred column, max 480 px |
| Lists | full width | full width, max 720 px | max 720 px |
| Display | — | — | rows sized in `vmin`; works from 1280 × 720 up |

**Content extremes** each component handles explicitly (and the catalog shows):

- **Names:** 1 character to 40+; Latin and Cyrillic; one word without spaces. One line with ellipsis in rows and on
  the scorer; the full name on tap or in a tooltip; the display shrinks the name size within a range before truncating.
- **Numbers:** scores up to 2 digits (deuce runs and 21-point games: "23 : 21"), Elo up to 4 digits, Δ up to ±3
  digits, places up to 3 digits; tabular figures, fixed slots so nothing jumps while counting.
- **Vertical lists** (leaderboard, matches, players, picker, fixtures): states **empty** (an invitation to act: "Add
  your first player"), **one item**, **typical**, **long** (200+ rows: windowed rendering above a threshold the builder
  picks, search where it applies), and **loading / error**. Sticky section headers where lists are grouped (A–Z,
  dates).
- **Horizontal lists:**
  - game chips — 1 (one game) to 7 (Bo7); they wrap to a second line on narrow screens rather than scroll;
  - segmented controls (formats, tournament tabs) — 2 to 4 segments; labels never truncate (shorter labels instead);
  - bottom tabs — exactly 4; the side rail can grow;
  - the display's game history — 0 to 6 finished games (Bo7), columns shrink before the names do;
  - bracket rounds — 1 to 6 (2–64 entries), on the pan/zoom canvas;
  - group tables — 3 to 8 rows, columns collapse to the essentials (place, name, W–L, points) under 360 px.
- **Counts that change layout:** 1 league (no switcher arrow) vs many (switcher lists them, searchable over 8); a league
  with 1 player (new match disabled with a reason) vs many; a tournament with groups only, knockout only, or both.

**Tests:** the catalog has a story per extreme above (empty / one / typical / max / long name / Cyrillic / 2-digit
score), each snapshotted at every viewport preset (§12); a check fails if any story has horizontal page overflow or
text clipped outside its box.

## 5. Motion system

**Principles**

1. **Motion answers a person's action** (a point, a tap, a swap) and shows what changed.
2. **Event screens reveal in beats; ordinary screens appear at once.** Event screens: game end, match summary,
   (Phase 10) tournament results. Lists, forms and settings render immediately; their motion only answers actions.
3. **Nothing makes a person wait.** Any sequence is skipped to its final frame by a tap; reduced motion
   (`prefers-reduced-motion: reduce`) always shows the final frame and replaces movement by an instant change. The one
   deliberate minimum is the saving loader (§7.3): at least one bounce (~0.5 s), so the step reads instead of
   flickering.
4. **One ambient animation in the whole app:** the first-run rally. Nothing else moves on its own.
5. **Every new UI feature gets a motion review** (where motion helps, which kind, how it degrades) — a rule added to
   06-engineering-rules (§14).

**Tokens** (Motion transitions and CSS custom properties share them):

| Token | Value | Use |
|---|---|---|
| `dur-instant` | 120 ms | press feedback, toggles |
| `dur-quick` | 250 ms | digit pop, chip appear |
| `dur-move` | 350–450 ms | serve ball, sheets, change of ends, list reorder |
| `dur-scene` | ≤ 3 s total | summary sequence (each beat ≤ 900 ms) |
| `ease-out` | `cubic-bezier(.2,.8,.2,1)` | most entrances and moves |
| `ease-in-out` | `cubic-bezier(.65,0,.35,1)` | change of ends (halves slide past each other) |
| `spring-land` | a light spring with one overshoot | the last chart point, the summary ball landing |

**Helpers** (`shared/ui/motion`): the token set; `useReducedMotion` wrapper; a **sequence helper** that runs named
beats, exposes `skip()` (jump to the final frame) and resolves instantly under reduced motion; a seeded random source
for animations that vary (rally, toss), injected so tests are deterministic (06 §5).

**Motion catalogue** (what moves where):

| Screen | Motion |
|---|---|
| Scorer | digit pops up from below on a point; serve ball slides to the server's half; halves slide past each other on a change of ends; game-end overlay fades in; referee sheet slides up |
| Summary | games appear one by one with a score tick; winner shot over the net (§7.3); decision buttons appear; on Confirm a ball bounces on a line while saving; Elo block slides up, Δ counts, "from → to" fades in; final actions appear |
| Display | digit pop; serve ball; game-end banner slides up from the bottom; idle "Next match" cross-fades |
| New match | toss ball bounces over the net (§7.4); sides swap like the scorer |
| League rating | rows move to their new places after a match (layout animation); Δ briefly highlighted |
| Player profile | Elo line draws in once; fill fades in; the last point lands; after a new match the 20-match window slides and grows by one, Elo counts |
| Bracket | animated "fit", "Live" and "My match" jumps; the winner's name moves into the next round |
| First run | endless rally (§7.9) |

## 6. Screen map and navigation (local pilot)

Navigation **B**: the top bar shows the current league with a switcher (`Office ▾`); tabs **Rating · Matches ·
Tournaments · Players**; the app opens the last league; settings from the top bar. On tablet/desktop the tabs become a
side rail. Screens:

- **First run** → your name (the device profile, "me") → create the first league.
- **League:** Rating (leaderboard) · Matches (history, filters) · Tournaments (list → tournament) · Players (members;
  add player, rename; remove from league).
- **Player profile:** Elo, W–L, place, chart, recent matches.
- **New match:** opponent picker → settings → sides & serve → scorer → summary; or → enter result → summary.
- **Scorer** (buttons mode, edit form, referee sheet) → **summary**.
- **Match view** (a finished match: games, Elo Δ, correct result, rated toggle, delete).
- **Tournament:** setup (name, rules, entries, seeding) → draw → Groups · Bracket · Matches; withdraw, correct,
  cancel.
- **Settings:** profile, data (storage status, export, import), about.
- **Display** (separate page, LM-7).
- Online, marked only: join / invites, devices / recovery, notifications / disputes, public tournament page.

Screens without a mock-up (matches list, players tab, match view, tournament setup, league settings) are built in
Phase 6 from the same components; their layout follows the mocked list pages.

## 7. Screens

### 7.1 Scorer — buttons mode (default)

- The table seen from the net: **left half = the player standing on the left at the real table** (`sides.left` of
  `match.started`, then the core's change of ends). Each half is one "+1" button for that side (`point.won`).
- Top: league · format, game number. Each half: name, big score, games won. The serve ball sits on the server's half.
- Bottom row: **Undo** (largest, under the thumb, `event.undone`), **Referee**, **Edit**.
- Game end: an overlay "Game to Anna · 11 : 8 · games 1 : 0 · Change ends" with "Next game"; the halves then slide
  past each other. Match end goes to the summary. The client never decides these: it renders the folded state
  (`05-live-scoring`).
- One game ("1 game" format): the only game is the deciding game, so ends change at 5 points (the core already does
  this); the UI shows it like any change of ends.
- Screen stays on while scoring (Wake Lock, LV-5); haptic tick on a point where available.

### 7.2 Scorer — remote layout, referee sheet, edit form

- **Remote layout** (wide screens, a third person scoring): the same table; the referee controls are a permanent side
  column instead of a sheet. Chosen by width, not by a setting.
- **Referee sheet** (phone): slides up over the dimmed table, built on `<dialog>`. One section per player, in table
  order: **Timeout** (greys out once used — one per match), **the next card by the rules** (Yellow → Yellow-red; Red
  always), received cards as marks by the name. A common row: **Let**, **Server is…** (`server.corrected`),
  **Expedite** (turns on the return counter), **Retired / walkover…** (`match.abandoned` with a reason and a winner).
  **No point-reason buttons**; the expedite return counter is the only way to award `expedite-13-returns`, and it
  appears only while expedite is on.
- **Edit form** (late start, fixes): finished games as rows of two numbers, the current game with ± steppers; "Apply
  score" turns the target state into a batch of `point.won` events appended in one call (`append-events`), points
  ordered so no game ends early; the first server is asked once if the match has not started. Removing points goes
  through undo; after the match ended the form is the result correction (`result.corrected`). One-game matches show
  one row.

### 7.3 Match summary — the confirmation screen

The summary is where a result is **confirmed and saved** — for a live match and for one entered after the fact. The
core requires the MT-7 confirmation on the batch that ends a match (`append-events`) and on `record-result`, so the
decisive point (or the entered result) is held on screen until **Confirm result**; nothing is written before it.

Layout: player names left and right (positional — the score reads "1 : 3" when the right player wins), the big score,
game chips, the Elo block, the actions.

Sequence (skippable by a tap in two parts: before the buttons, and after Confirm):

1. Names and "0 : 0"; game chips appear one by one, each with a score tick; chips won by the winner get an orange
   outline.
2. The winner's name grows, a net briefly appears between the names, the ball arcs from the winner over it, touches
   the loser's side (a ring), flies off the edge, the loser's name flinches toward the shot, an orange underline is
   drawn under the winner from the screen edge toward the net — mirrored when the winner stands on the right.
3. **Decision:** **Confirm result** (primary) and **Back to scoring** (live: undoes the decisive point and returns to
   the scorer; after the fact: back to the form). The tap-to-skip never confirms.
4. **Saving:** the buttons give way to a ball bouncing on a line ("Saving…") for as long as the save takes, at least one
   bounce; the ball then pops away. A failed save shows the error in place and brings the buttons back.
5. **Elo** (read from the rating projection after the save — the client computes no rating): the block slides up, Δ
   counts to its value, then "1600 → 1612" fades in. A friendly (unrated) match skips this beat.
6. **Final actions:** **Play again** (same players and format → sides & serve) and **Back to league**. Later: Dispute,
   confirmation from the opponent's own device.

If the app is closed before Confirm, the match stays live at match point (the decisive point was never stored); the
scorer shows it again on reopening. Retired / walkover / disqualified endings use the same screen with the reason
under the score and no winner shot for `other`.

### 7.4 New match

1. **Opponent picker** (own screen): search field focused with the keyboard open; without a query — Recent opponents,
   then all league members A–Z with rating; "+ New player" at the end. Player A defaults to "me" and can be changed in
   step 2.
2. **Settings:** the two players (tap to change), **format: 1 game · Bo3 · Bo5 · Bo7**, **Counts for rating**, "Game
   to 11 points" (the legacy 21-point preset hides behind it); defaults from the league settings (an office league may
   default to "1 game"). Actions: **Score live** / **Enter result**.
3. **Sides & serve** (live): the table; tap a half to give it the serve, "Swap sides", **Random toss**. Fair toss: the
   end of the lot's winner is drawn 50/50 from the injected random source (crypto-backed in the app, seeded in
   tests), then a bounce count is drawn uniformly from 6…11 among the counts whose parity lands on that end; the ball
   bounces over the net that many times and the player standing there wins the lot (reduced motion: at once; a tap
   skips to the drawn result). Then the choice of Law 2.13.1–2.13.2: the winner chooses **Serve**, **Receive** or
   **End**; the opponent takes the other choice — the end ("Swap sides") after serve or receive, serve or receive
   after the end. Start waits until someone serves. The toss may be repeated, or overridden by tapping a half
   (the manual path, for a lot done at the table), before Start. Start emits `match.started {firstServer, sides}`
   — no core change.
4. **Enter result** (after the fact): game rows with numeric keypad, the cursor moves on, the next row appears while
   the match is undecided, the running "2 : 1" is live; errors from `RESULT_INVALID` shown under the field in plain
   words. **Continue** → the summary, which confirms and saves (§7.3). One game → one row.

### 7.5 League → Rating

Place, name, last Δ, Elo; "you" badge on the device owner's player; floating **+ Match** (orange). After a match the
rows move to their new places.

### 7.6 Player profile

Elo, W–L, place; the Elo chart of the last 20 matches (draw-in animation, tap/hover shows the match and Δ, the last
point in orange); recent matches with result and Δ (RT-3).

### 7.7 Tournament

- **Groups:** a table per group — place, player, W–L, match points, games; an orange left mark = advances; a dashed
  "lot" badge when `provisional` (the place was drawn by lot and the group still has an unplayed fixture); tapping a row
  shows `decidedBy`.
- **Bracket:** a canvas that is never squeezed: drag to pan, pinch / wheel to zoom around the pointer, double-tap to
  zoom in, buttons + / − / fit, chips **Live** and **My match** that fly to that match, a mini-map; empty slots name
  their source ("Winner SF2", "2nd Group B"); the live match has a blue frame.
- **Matches:** the fixture list with start / record result.

### 7.8 Settings and data (LM-4, LM-5)

Always visible: "Your data lives only on this device…". Storage status from `navigator.storage.persist()` (green
"persistent" or an orange explanation when refused). Export (with the date of the last export), Import (replaces
everything — a confirmation screen with the file's summary, as the core's `inspect-import` returns it). About with the
version.

### 7.9 First run

One screen on the table surface: the rally on top, "Keep score. Keep the rating.", one line on local storage, the
name field, **Start**. The rally: the table from above; each shot starts where the last one ended; random speed,
arc height, bounce point on the far half and a gentle side curve, within bounds (lateral change ≤ 0.3 of the table
width; the bounce point is drawn evenly from the reachable band with a gentle pull toward the centre line, so the
rally never clings to one edge); the ball's height shows through its size and the offset of its shadow, and the shadow
is drawn only within the table (clipped to its edges); exactly one bounce per side; it never
stops. Reduced motion: a still ball on the table. Rendered on a `<canvas>`.

## 8. Display page

A separate page (`display.html`, plain DOM, no React, no Motion), dark table surface, large type sized in `vmin`:

- Two **broadcast rows**, one per player: serve ball, name, small history of finished games (won games brighter),
  games-won box, big points box. Card marks and "T" (time-out used) next to the name. Header: league · format, game
  number. Rows do not swap on a change of ends (stable for spectators).
- **Game end:** a light banner slides up from the bottom ("Game to Anna · 11 : 8") for ~1.8 s, the game moves into the
  history, points reset. **Match end:** the summary's winner shot at TV scale. **No match:** "Next match: Maria vs Oleg"
  or the league name.
- The scoreboard is one self-contained block, so later formats (an OBS overlay on a transparent background) can reuse
  it.

## 9. Scoreboard data contract (LM-7)

New requirement (added to 02-prd §4.7 in this phase): **LM-7 (S) — local scoreboard window:** in local mode the
scoreboard page can be opened in another window or tab of the same browser on the same device (e.g. a laptop with a TV
as a second screen) and follows the match being scored. Phones need the server (Phase 9).

Design of the channel (built in Phase 6): a **match feed** interface the display subscribes to, with two
implementations — local (`BroadcastChannel` between same-origin windows for changes + IndexedDB for the initial state)
and online (WebSocket, Phase 9). The feed delivers a **scoreboard view** — names, points, games won, finished games,
server, cards, time-outs, status — derived from the core's folded match state, so the display never loads the core.
Playwright opens the scorer and the display in two pages of one browser context and checks that every point, undo and
match end arrive in order. ADR-0011 excludes separate TV scoreboards on other devices; a second window on the same
device does not contradict it, so no ADR is needed.

## 10. Catalog and the kept mock-ups

- **Mock-ups:** the approved companion screens are copied to `docs/design/mockups/` as self-contained HTML (fonts as
  local files next to them, no network), with a short `docs/design/README.md` index. They are a snapshot like this
  spec: not edited later.
- **Catalog:** a third Vite entry, `apps/web/catalog.html` + `src/catalog/`, **not** in the production build
  (`rollupOptions.input` keeps only `index` and `display`; `check-build-output.mjs` fails if a catalog chunk appears)
  and therefore not in the image or the APK. It is built on its own (`pnpm --filter @edgepong/web catalog:build` →
  `dist-catalog/`) to open locally or share as static files, and served with the **same CSP** as the server.
- Content: foundations (colours, type scale, spacing, radii, motion tokens with live demos), every component in every
  state on light and on table surfaces, the scorer-family widgets, and a **Flows** section that hosts the prototype
  (§13). Viewport presets as in §4.5.
- The catalog may import any layer of `apps/web` (it plays the `app` role); nothing in `src/` imports `src/catalog`
  (depcruise rule).

## 11. Components

**Built in this phase** (`shared/ui`, Tailwind classes over the tokens; no component injects `<style>`):

- Foundations: tokens as CSS custom properties in `@theme` (Tailwind v4), fonts, the motion module (§5).
- Controls: Button (primary = ball, secondary = outline, quiet), IconButton, SegmentedControl, Switch, TextField and
  SearchField, ScoreField (numeric game score input with auto-advance), Stepper (± for the edit form).
- Structure: TopBar with league switcher, TabBar / SideRail, ListRow, Section header, Badge ("you", "lot", card
  marks, "T"), Delta (±Δ with ▲/▼ and colour), EmptyState, InlineError, Banner.
- Overlays on native elements: **Sheet** (`<dialog>`, slides up, drag-to-dismiss), **Dialog** (`<dialog>`),
  **Popover** (Popover API) — focus, `Escape`, backdrop and inert page from the platform.
- Table family (widgets): Court (the two halves + net), ServeBall, ScoreDigit (pop), GameChip, GameEndOverlay,
  RefereeSheet, EditScoreForm, MatchSummary (with the sequence and the confirm → saving → Elo steps), SavingBall
  (loader), TossControl.

**Specified here, built in Phase 6:** EloChart, BracketCanvas, GroupTable, Leaderboard reorder, the first-run Rally,
the opponent picker and the display page (§8).

All visible text goes through i18n keys (PL-3). Components take data as props; none calls the core or storage.

## 12. Testing

- **Unit (Vitest + Testing Library):** components' behaviour and states; the sequence helper (beats, skip, reduced
  motion) with fake timers; the toss (fair side, parity of the bounce count) with a seeded source; the edit form's
  "target score → batch of points" mapping (games never end early, the totals match) — failure paths included.
- **Catalog (Playwright, against `vite preview` of the catalog build with the production CSP):**
  - visual snapshots of every catalog story at every viewport preset (§4.5), with reduced motion emulated so frames are
    final and stable; snapshots are generated and compared only inside the pinned Playwright container (fonts and
    rendering must match CI);
  - **axe** on every story (WCAG 2.2 AA), visible focus on keyboard navigation;
  - **no overflow:** no horizontal page scroll and no text outside its box in any story at any preset (§4.5);
  - **CSP:** a `securitypolicyviolation` listener fails the test on any violation (catches a stray `<style>`, e.g.
    `popLayout`);
  - the prototype flow: score a Bo3 to the end, undo across a game boundary, open the referee sheet, apply an edit,
    reach the summary, **Back to scoring** undoes the decisive point, score it again, skip by tap, **Confirm** → the
    match is finished in the store with its confirmation and Elo appears; a failing save shows the error and keeps the
    buttons; the same flow with reduced motion.
- A lint rule forbids `mode="popLayout"` and direct `style` attributes in markup strings.
- Retries 0; deterministic time and randomness (06 §5).

## 13. Prototype

The scorer, the summary and the new-match settings + toss, as real FSD slices (`widgets/scorer`,
`widgets/match-summary`, `features/score-point`, `features/undo-event`, `features/referee-actions`,
`features/start-match`, …) mounted in the catalog's Flows section, driving `@edgepong/app-core` over the in-memory
store with fixed players and a league. Phase 6 mounts the same slices in app routes over IndexedDB. The web app starts
to depend on `@edgepong/app-core` in this phase (03 §1 diagram updated).

## 14. Docs and records

- **ADR-0013** (new): client UI — native `<dialog>`/Popover instead of Radix overlays that inject styles, the CSP stays
  `style-src 'self'`; Motion for client animations, not in the display; no `popLayout`.
- **01-stack:** §3.1 caveat resolved (link ADR-0013); §6 adds Motion and the self-hosted fonts.
- **02-prd:** LM-7 in §4.7; §7 roadmap row 5 points to this spec.
- **03-architecture §5:** `catalog.html` / `src/catalog` (dev-only entry), `shared/ui/motion`, `web → app-core`.
- **05-live-scoring:** the scorer UI paragraph — no point-reason buttons; the expedite return counter.
- **06-engineering-rules:** the motion review for every UI feature; catalog stories for every `shared/ui` component;
  the catalog test level in §5.
- Manifest `theme_color` / `background_color` → `table-deep`.

## 15. Calls made in writing this spec (for the owner to check)

- Catalog, chart, bracket canvas, rally, opponent picker and the display page are specified here but built in Phase 6;
  Phase 5 builds foundations, the scorer family, the summary and the new-match settings + toss (§11).
- No full dark mode in the MVP: light pages + dark table surfaces.
- Prototype runs on the in-memory store from `@edgepong/app-core/testing`, mounted only in the catalog.
- Visual snapshots run only in the pinned Playwright container; the catalog preview sends the production CSP.
- Motion is loaded with `LazyMotion` + `m` components to keep the client bundle small.
- LM-7 is an **S** requirement.
- Manifest colours follow `table-deep`.

## 16. Left to the builder

Exact token names and Tailwind wiring; component APIs; the catalog's story format and navigation; the order of points
in the edit-form batch (any order that never ends a game early); the mini-map and gesture details of the bracket
(Phase 6); exact durations within the token ranges; the haptic API wrapper.
