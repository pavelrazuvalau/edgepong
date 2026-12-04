# Phase 3 addendum 2: ITTF compliance follow-ups from the PR review — design

- **Status:** Approved · 2026-12-04 (the pre-merge review of PR #10 found the gaps; the owner decided to fix them in
  the same PR)
- **Supersedes:** parts of [2026-12-01-ittf-compliance-design.md](2026-12-01-ittf-compliance-design.md) — §2 row
  "Expedite next server" and the introduction of §3 (when a knockout draw rule may be relaxed). That spec stays as
  the snapshot it was; this one records what changed and why.
- **Requirements:** LV-9, TR-6, TR-7.
- **Rule sources:** as in the superseded spec ([`docs/references/ittf/`](../references/ittf/README.md)).

## 1. Expedite next server (supersedes 2026-12-01 §2, row "Expedite next server")

| Rule | Before | Now | Source |
|---|---|---|---|
| Expedite next server, `ballInPlay: false` | the receiver of the last **scored** rally | the receiver of the **preceding rally** — a scored point or a let (a let is a rally); no rally yet in the game → the game's first server by match order. Penalty points stay non-rallies (2026-12-01 §2) | Law 2.15.3, Law 2.5; HMO 15.2.1 |

Also: a `point.won` carrying `reason: 'penalty'` is rejected (`POINT_REASON_INVALID`); penalty points are derived
from `card.issued` only.

## 2. When a knockout draw rule is relaxed (supersedes 2026-12-01 §3, introduction)

The rule order of 2026-12-01 §3 stands. What changes is when a rule may be given up:

- A rule is kept whenever a draw satisfying it and the higher rules **kept before it** exists.
- It is relaxed when proven impossible, **or** when its bounded search (4 runs, max(256, 16 · n) placements each) is
  exhausted first. The second case is the accepted residual: a draw keeping the rule may then exist.
- The draw reports every relaxed level with its reason (`'impossible'` or `'budget'`) as `drawNotes` on the knockout
  state and the stage projection, so an organizer sees what was given up and why.
- The search budget is an internal guard; a caller passing anything but a positive integer is a programming error.

**Why:** "relaxed only when proven impossible" cannot be guaranteed within a bounded search on large draws; reporting
the reason makes the residual visible instead of silent.

## 3. Where it lives

The living docs carry the rules: `docs/05-live-scoring.md` (expedite, `point.won` reasons), `docs/03-architecture.md`
(draw notes), and `docs/references/ittf/audit-checklist.md` (E2, E3, K4).
