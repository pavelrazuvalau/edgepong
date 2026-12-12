# Scorer court: names and games won readable from the table

- **Date:** 2026-12-12 · **Branch:** `fix/scorer-type-scale`
- **Requirements:** LV-1 (scorer), LV-6 (large type, games won), PL-1 (phone / tablet / TV layouts).
- **Supersedes (in part):** [2026-12-10-design-system-design](2026-12-10-design-system-design.md) §7.1 ("Each half:
  name, big score, games won") and the scorer part of §4.5's name rule ("One line with ellipsis … on the scorer").

## 1. Intent

Checked in the catalog after Phase 5, the court reads badly beyond arm's length: the player's name is a fixed 16 px
on every screen (16 px on a 1920 px TV), the score stops at 9 rem, "Games N" is 14 px, and a card badge lifts one half
above the other. The phone sits by the table during the local pilot, so the names and the games won must be readable
from there, and the court must fill a large screen.

## 2. Decisions (owner, in the browser)

- **Score:** sized by the half it sits in (each half is a size container), no fixed cap.
- **Name — option D:** one line, at most **12 characters** (graphemes, so Cyrillic and combined characters are never
  cut in half); a longer name shows its first 11 characters and "…". The font is Fira Sans Condensed 600 and its
  size comes in **three steps by the length of the longer of the two shown names** (≤ 6, ≤ 9, ≤ 12 characters), each
  as large as that many characters allow in the half, so both halves always match and a short pair is large
  (phone ~37 px, TV ~96 px) while a long one still fits on one line (phone ~24 px). The full name stays in the
  tooltip and in the half's accessible name.
- **Games won — option B:** the word "Games" goes; the games score is one chip at the near end of the table that
  straddles the net, **left number = the left player**. It is two boxes, one each side of the centre line, with the
  net drawn over them, so the net itself is the divider and the line is exact. The chip is decorative for assistive
  technology (each half's description already says the games won) and lets taps through to the halves. It is not
  shown in a one-game match (`rules.gamesToWin === 1`).
- **Card marks — option A** (decided after the final review found text badges wrapping on a 320 px phone and running
  under the games chip in landscape): on the court the marks are drawn as cards, as scoreboards do — yellow = a
  yellow card shape, yellow-red = a yellow and a red card fanned, red = a red card shape, time-out = "T" in a white
  box — in one row under the score that never wraps, sized by the half. Each mark is an image named with its text
  ("Yellow card", "Yellow-red card", "Red card", "Timeout") for assistive technology and in a tooltip. Text badges stay
  everywhere else (referee sheet, lists).
- **Alignment:** every half keeps the same rows (name, score, card marks — the marks row is always there and one line
  high), so a card never lifts one half and the marks never reach the games chip.

## 3. Approaches considered

Name: A — a fixed size that fits 16 characters (too small for ordinary names: ~19 px on a phone); B — size by name
length with a 16-character limit (long names stay ~19 px); C — a fixed size that fits 10 characters (cuts long names
hard, short names still small); **D (chosen)** — B's steps with a 12-character limit. Two-line names were rejected by
the owner.

Card marks: **A (chosen)** — card shapes under the score; B — in the outer top corner (far from the eye, shares
the top edge with the serve ball); C — next to the name (takes width from the name's size step).

Games won: **B (chosen)** — a chip on the net; A — pips toward the match (one dot per game needed); C — a boxed digit
under the score (two numbers per half); D — marks on the end line (least readable); E — a large digit with a small
"GAMES" caption.

## 4. Out of scope

The referee column on wide screens (pressed up close, not read from afar), the game-end overlay, the summary and the
display page (LM-7, its own design in the Phase 5 spec §8).

## 5. Tests and docs

- Unit: name limit (12 graphemes, Cyrillic, combining marks, exactly 12 kept whole); the shared size step (chosen by
  the longer name, same class on both halves); the chip (left/right order follows the halves after a change of ends,
  absent for `gamesToWin: 1`, hidden from assistive technology); no "Games" text.
- Catalog: stories for a one-game match and for the chip after a change of ends; the existing long-name stories;
  visual snapshots regenerated in the container; a check that both halves keep the name and the score on one level.
- `05-live-scoring` scorer-UI paragraph: the court shows names (one line, ≤ 12 characters) and the games chip on the net.
