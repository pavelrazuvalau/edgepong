# Phase 3 addendum: ITTF compliance corrections — design

- **Status:** Approved · 2026-12-01 (decided by the owner: "fix all ITTF non-compliances")
- **Supersedes:** parts of [2026-11-29-domain-design.md](2026-11-29-domain-design.md) — §4.3 (time-out timing, expedite
  next server) and §4.5 ("Separation overrides the seed tiers"). That spec stays as the snapshot it was; this one records
  what changed and why.
- **Requirements:** LV-9, TR-6, TR-7.
- **Rule sources:** the official texts listed in [`docs/references/ittf/`](../references/ittf/README.md) (with the audit checklist) — ITTF Statutes 2026
  (Laws ch. 2, Regulations ch. 3; in force as Rules under the ITTF Constitution 2026, Art. 55.4) and the Handbook for
  Match Officials, 18th ed. (2026), cited as HMO.

## 1. Why

After Phase 3 was implemented, two independent audits compared the code with the official texts: a first audit, then a
blind re-audit that saw only the texts and the code. Together they found six departures from ITTF. The owner decided
to comply fully; this addendum records the resulting rules. Golden vectors quoting the Handbook
(`packages/domain/src/scoring/__vectors__/ittf-hmo.json`) now pin the scoring rules to ITTF's own wording.

## 2. Scoring (supersedes spec §4.3 where they differ)

| Rule | Before | Now | Source |
|---|---|---|---|
| Time-out timing | accepted at any time in play | accepted only after at least one **rally** in the current game — a `point.won` or a `let.called` (a let is a rally); penalty points are not rallies, so a game opened at 0:1 by a carried penalty rejects it (`TIMEOUT_NOT_ALLOWED`) | Reg 3.4.4.2.3; HMO 13.1.1; Law 2.5 |
| Expedite next server | inferred from a preceding `let.called` | `expedite.started { ballInPlay: boolean }`: `true` → the server of the interrupted rally; `false` → the receiver of the preceding rally — a scored point or a let (a let is a rally, Law 2.5); no rally yet in the game → first server by match order | Law 2.15.3, 2.5; HMO 15.2.1 |
| Penalty points and the expedite server | a penalty point counted as a point served by the player due at that score, so it moved "the last rally" | a penalty point is **not a rally**: it changes the score (and so who serves next by the normal order, HMO 17.3.2) but never "the receiver of the preceding rally"; with no rally yet in the game, `ballInPlay: false` gives the game's first server by match order | Law 2.15.3; HMO 15.1.3, 15.2.1, 17.3.2 |

## 3. Knockout draw (supersedes spec §4.5 "Separation overrides the seed tiers")

Rules in priority order. Each is a property of the finished draw (not of the order lots are drawn) and is kept
whenever a draw satisfying it and the higher rules kept before it exists. A rule is relaxed when proven impossible,
or when its bounded search (4 runs, max(256, 16 · n) placements each) is exhausted first — the accepted residual:
a draw keeping it may then exist. The draw reports every relaxed level with its reason (`'impossible'` or
`'budget'`) as `drawNotes` on the knockout state and the stage projection.

1. Byes against seeds 1…b in seed order (Reg 3.6.1.2).
2. Seeds 1 and 2 fixed; **every entry stays among its own seeding tier's places** (3–4, 5–8, 9–16, … per Reg 3.6.2.3).
   Never relaxed — ITTF never moves a seed out of its seeded places.
3. Separation by `separationKey`, as for Associations, "as far as possible" (Reg 3.6.3.1, 3.6.3.3–4):
   a. a key's 1st and 2nd entries in different halves;
   b. its 3rd and 4th in quarters not occupied by the first two;
   c. its 5th and later entries separated only in the first round (no same-key meeting in round 1).
4. Byes spread as evenly as possible over halves, then quarters, then eighths (Reg 3.6.1.2).

Consequences: for groups → knockout (each group's qualifiers share a key) the halves rule always holds — a runner-up
lands in the other half from its own group winner. Only unusual key distributions may relax 3b or 3c.

## 4. Kept as decided

- Red card = play suspended until the referee disqualifies (abandon) or lets play continue (undo); cards to coaches
  and advisers are out of scope (Reg 3.5.2.7 not modelled).
- Every entry of a knockout is seeded by rank (Reg 3.6.2.2 caps the number of seeds, it does not require unseeded
  entries).
- The 21-point legacy preset, walkover/retirement credits in group ratios and "group = association" separation remain
  product choices outside the Statutes.
