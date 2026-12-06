# Automatic event disqualification — design (Phase 4b addendum)

Status: draft for owner approval · 2026-12-06 · Requirement: **TR-12** (new) · Builds on
[2026-12-05-app-core-4b-design.md](2026-12-05-app-core-4b-design.md) (§5.4 derived walkovers, §11.2).

## Why

Our ITTF audit of Phase 4b (2026-12-06, finding B3) found that a player disqualified from two matches of a
tournament stays in it: their next fixtures stay open. Reg 3.5.2.9 says the player is automatically disqualified from the
event; Reg 3.5.2.11 says an event disqualification forfeits the title, medal or place. Today the organizer can only
withdraw the player by hand, which keeps the place reached. The owner decided (2026-12-06) to close the gap in Phase 4b.

## Goals · non-goals

- Goal: after the second match disqualification the entry is out of the event without any organizer action; its
  remaining fixtures become walkovers (2 / 0 match points, never rated, Reg 3.7.5.1); its place is forfeited.
- Goal: corrections and voids keep working: if a disqualification is corrected or voided, the entry is back.
- Non-goal: disqualification for misconduct decided outside a match (referee decision, Reg 3.5.2.x other clauses) —
  the organizer still uses withdrawal; no new command.
- Anti-goal: moving other entries up. Variant A (owner): nobody moves up; the forfeited place stays empty.

## Approaches

1. **Rule in the domain (chosen by the owner).** The pure tournament pipeline counts the entry's `disqualified`
   losses among the given results and, from the second one, treats the entry as withdrawn; standings mark it.
   + all ITTF rules stay in `packages/domain`, vector-tested, reused by the server in Phase 8; − touches the audited
   domain, results gain a time field.
2. Rule in the app core: app core counts disqualifications, passes them as ordinary withdrawals and marks the view.
   − an ITTF rule outside the domain (breaks the `docs/03` layer boundary), duplicated on the server, no vectors.

## Design

**Rule (domain, `tournament/pipeline`).** An entry is *event-disqualified* when at least two of the tournament's given
results are losses of that entry with outcome kind `disqualified`. Given results are kept matches only (the app core
already drops voided and deleted ones, `fixtureResult`); a live match abandoned by a disqualification counts; derived
walkovers never count. The entry is out from the end time of its second such match.

- **Effect = withdrawal.** From that time the entry is treated exactly as a withdrawn entry (§5.4): every pending
  fixture without a given result and without a live match becomes a derived walkover for the opponent; a fixture with
  a live match waits for it; a slot it already holds in a later stage keeps it and the opponent advances (audit W6).
  Of two out sides of one fixture the later one wins (§11.2). If the entry also withdrew by hand, it is out from the
  earlier of the two times.
- **Results stand.** Its played matches keep counting in group tables (as decision D8 for withdrawals); results already
  given after the second disqualification also stand (given results are never derived — same rule as §5.4).
- **Place forfeited (variant A).** Domain `Standing` gains `disqualified: boolean`. Ranks are computed as today and
  never shifted; a row with `disqualified: true` means that place is forfeited and shown empty. Group standings carry
  the same flag (the entry stays in its table with its results).
- **Time of a result.** Domain `FixtureResult` gains the end time of the match (epoch ms) — needed only to order
  "out" times (§11.2 tie-break, earlier-of with a manual withdrawal). Existing vectors get it as an added input; no
  expected value may change.

**App core.** Supplies each result's end time from the match record (the time the match reached its outcome);
`StandingView` (contracts) gains `disqualified: boolean`; `toView` maps it. No new command, record or migration:
nothing is stored, so export/import is unchanged. No business log line: the state is derived on read (spec 4b §5.4).

**Corrections and voids.** Re-projection handles them: correcting or voiding one of the two disqualifications removes
the derived walkovers and the flag; their fixtures are pending again. Correcting a played result into a second
`disqualified` makes the entry out from that match's end time.

## Tests and docs

- Domain vectors: group of 4 (two DQ losses → third fixture walkover, flag in standings, places not shifted);
  knockout finalist disqualified twice across stages → final walkover, 2nd place forfeited; one DQ voided → back in;
  DQ + manual withdrawal → earlier time; both sides out → later one wins.
- App-core: one journey step per store (record two DQ results through `tournaments.recordResult`, check the view),
  and a correction that removes one DQ.
- Docs: PRD TR-12 (new ID, before this spec is merged); `docs/references/ittf/audit-checklist.md` AC8 → compliant
  with the vector names; `docs/03-architecture.md` tournament projection note.

## Left to the builder

Field names (`disqualified`, the result time field), where the count lives inside the pipeline (next to
`withdrawalRules`), and which match timestamp is "the end" if the record has more than one candidate.
