# Design records (Phase 5)

Mock-ups approved or compared with the owner in the Phase 5 brainstorm
([spec §2](../specs/2026-12-10-design-system-design.md#2-how-the-design-was-decided)). Each file is standalone HTML:
open it in a browser, no server or network needed (fonts are local files in `mockups/fonts/`, SIL OFL 1.1).
They are a snapshot like the spec — not edited later; the code and the catalog are the source of truth.
Superseded variants are kept on purpose, to show what was compared. The waiting-screen sketch (13) is not kept.

`build-mockups.mjs` produced them from the brainstorm fragments (provenance only; the fragments are not in the repo).

| File | What was decided on it |
|---|---|
| [01-app-map](mockups/01-app-map.html) | Navigation: **B**, league switcher on top + tabs (A league list, C action-first home rejected) |
| [02-visual-direction](mockups/02-visual-direction.html) | Visual direction: **A "Table"** (table blue, white lines, orange ball); B flip scoreboard, C rubber rejected. Other typefaces shown here fall back to system fonts offline |
| [03-scorer](mockups/03-scorer.html) | Scorer first pass (superseded by 04) |
| [04-scorer-v2](mockups/04-scorer-v2.html) | Scorer: referee controls in a bottom sheet; point reasons dropped |
| [05-summary-v3](mockups/05-summary-v3.html) | Summary reveal in beats; winner-moment options 1 and 2 (superseded by 06, 07) |
| [06-winning-shot](mockups/06-winning-shot.html) | Winner moment: **B, the shot over the net**; the orange underline kept as the fallback |
| [07-summary-final](mockups/07-summary-final.html) | Summary sequence: games one by one, winner shot, Elo as its own beat, actions (superseded by 15 for the confirmation) |
| [08-summary-sides](mockups/08-summary-sides.html) | Summary with the winner on the right (mirrored) — the approved companion to 07 |
| [09-display-and-new-match](mockups/09-display-and-new-match.html) | Display page as broadcast rows (names do not swap on a change of ends); first new-match flow (superseded by 10) |
| [10-new-match-v2](mockups/10-new-match-v2.html) | New match: opponent picker, then settings, then sides and serve / enter result; 1 game, Bo3, Bo5, Bo7; manual or random toss |
| [11-other-screens](mockups/11-other-screens.html) | League rating, player profile, tournament, settings and data, first run |
| [12-chart-bracket-rally](mockups/12-chart-bracket-rally.html) | Animated Elo chart, bracket as a pan and zoom canvas, first-run rally animation without a bounce mark |
| [14-fonts-cyrillic](mockups/14-fonts-cyrillic.html) | Type: **B, Fira Sans Condensed + Fira Sans** (Saira has no Cyrillic). Exo 2, Oswald and Onest are shown but not bundled |
| [15-summary-confirm](mockups/15-summary-confirm.html) | **Chosen:** the summary is the confirmation screen; the match is saved by Confirm result, Elo shown after the save |
