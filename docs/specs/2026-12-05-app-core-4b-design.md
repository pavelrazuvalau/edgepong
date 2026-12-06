# Phase 4b — application core: tournaments, export/import (design)

- **Date:** 2026-12-05 · **Phase:** 4b of the roadmap ([02-prd §7](../02-prd.md#7-implementation-roadmap))
- **Relies on:** [ADR-0011](../adr/0011-local-mode-and-shared-app-core.md) (local mode, shared app core, export/import
  in the local pilot), [ADR-0012](../adr/0012-players-separate-from-accounts.md), [ADR-0008](../adr/0008-elo-as-projection.md),
  [03 §3.2](../03-architecture.md) ("tournaments are a projection", `MATCH_MANAGED_BY_TOURNAMENT`,
  `CORRECTION_AFFECTS_BRACKET`), the Phase 4a design [2026-12-04-app-core-4a-design](2026-12-04-app-core-4a-design.md)
  (persistence pattern, levels of truth, ports) — everything there still holds unless this spec says otherwise.
- **Requirements (local parts):** LM-1 (tournaments), LM-3 (export, a real schema migration), LM-5; TR-1, TR-2
  (organizer adds entries), TR-3, TR-4, TR-5, TR-6, TR-7, TR-8 (without tables), TR-10, TR-11
- **Not here:** TR-9 public page, TR-2 self sign-up and deadline, LG-6 tables and TR-8 table assignment (online /
  Phase 6), UI (Phase 6)

## 1. Intent

Phase 4a gave the core players, leagues, matches and rating. 4b adds the last two things local mode needs before the
client (Phase 6) is only UI: **running a tournament** on one device (J4 without the public page and TV scoreboards) and
**moving all local data to a file and back** (the last step of J9, and the stopgap for "phone + web on the same data").

The rules are already in `@edgepong/domain/tournament` (Phase 3): plan validation, seeding, round-robin groups,
knockout draw with separation and byes, the stage pipeline (`projectTournament`) and the correction simulation
(`simulateCorrection`). 4b stores the inputs, links fixtures to matches and exposes the use cases.

**Success:** a local J4 journey (12 players seeded by Elo → 3 groups → top 2 → 8-draw with byes, live and
after-the-fact matches, a correction that voids a started match, a withdrawal, final standings) and a local J9 tail
(export → import into a fresh store → every query answers the same; import over existing data replaces it) pass as
core-level tests against the in-memory and the IndexedDB store; app-core and storage-indexeddb coverage ≥ 90%.

### Goals

- A `tournaments` context in `app-core`: records, use cases, the projection read path.
- `matches` learns about tournament matches: a link to the fixture, status `voided`, managed-match guards.
- A `data` context: export to one versioned file, inspect a file, import by replacing everything.
- IndexedDB schema v2: the first migration that changes existing data (LM-3).
- The Phase 3 tournament carry-over and the 4a PR deferred "4b" items (§10).

### Non-goals

- Replacing a withdrawn player with another one; merging an imported file with existing data; sync between devices;
  public pages, tables, notifications; persisting the tournament projection; encryption of the export file.

### Anti-goals (a failure even if it "works")

- A stored tournament state that can disagree with the matches (standings, bracket or advancement stored anywhere).
- A tournament rule decided in `app-core` that the domain already decides, or a format-specific `switch` in the core.
- An import that leaves the device half-replaced, or that accepts a file whose data the core would later refuse.
- A cache that shows a stale bracket after a correction.

## 2. Approaches (decided)

**Import semantics** — chosen by the owner: **B, replace everything**.

| | Option | Outcome |
|---|---|---|
| A | import only into an empty device | safe, but every move needs a manual wipe first |
| **B** ✔ | replace everything after an explicit confirmation, in one transaction, with a "file vs device" summary | fits J9 and "move a copy"/restore; the risk of overwriting newer data is handled by the summary and confirmation |
| C | merge | is sync: version conflicts, two "me" profiles, duplicate players — ruled out in 4a |

**Withdrawal after the draw** — chosen by the owner: **A + C**.

| | Option | Outcome |
|---|---|---|
| **A** ✔ | the field is frozen after the draw; a withdrawn entry loses its remaining matches by walkover (ITTF) | no new domain logic |
| B | replace a withdrawn entry with another player | new domain logic, harder corrections — v1.x |
| **C** ✔ | undo the draw while no tournament match exists | fixes a wrong field before play starts |

**Tournament state** — chosen by the owner: **A, store the inputs, project on read**.

| | Option | Outcome |
|---|---|---|
| **A** ✔ | store plan, entries with seeds, draw seed, fixture ↔ match links; every read runs `projectTournament` over the match results | one truth; a correction is just another match result; measured cost below |
| B | a stored projection with a watermark, like the rating | faster reads on big tournaments; another level-2 cache with staleness and verify, no gain at club sizes |

Measured on the Phase 3 domain (laptop, Node 26; realistic outcomes: 5-game matches with deuces, ~8% walkovers, ~5%
retirements, 6 clubs for separation): full recompute 2 ms (12 players, J4) … 23 ms (64 players, groups of 5, top 3,
25 byes — the worst case, driven by the draw, not the match count); a correction simulation 3.5–25 ms. A phone is
3–5× slower. So: no stored projection; a **tournament version** (§4.2) is the key for an in-memory cache in the Phase 6
client, and a core benchmark (§9) tracks the worst case. Never a time-based (TTL) cache: it shows a stale bracket after
a correction by design.

**Import mechanics** — chosen by the owner: **A, a record snapshot**.

| | Option | Outcome |
|---|---|---|
| **A** ✔ | the file holds the level-0 records as stored; import validates the whole file, then a new store operation replaces everything in one transaction; derived levels are rebuilt | exact copy (same ids and times — what the v1.x move to a server needs), atomic, fast |
| B | replay the file as commands | ids and times would have to be faked; slow; a failure midway leaves partial data |

## 3. Packages and boundaries

No new package. `app-core` gains the contexts `tournaments` and `data`; `contracts` gains their schemas; the
dependency rules of 4a §3 hold unchanged.

```
packages/app-core/src/
├─ tournaments/   commands/, queries/, tournament.record.ts, tournament-entry.record.ts, project.ts (read path), ports
├─ data/          commands/import-data.command.ts, queries/export-data.query.ts, queries/inspect-import.query.ts,
│                 file-migrations.ts, validate-snapshot.ts
└─ …              (4a contexts)
```

- **Direction:** `tournaments → matches` (through `matches/index.ts`: draft builders for a tournament match, a
  `TournamentMatchReader` port), `tournaments → leagues` (members), `tournaments → rating` (current ratings for seeding).
  `matches` never imports `tournaments` (03 §3.2): it only knows the opaque link `{ tournamentId, fixtureId }` on a
  match and refuses direct changes to a linked match.
- `data` reads and writes every record kind through `ReadTx`/`Store` directly. It is the one context allowed to: it
  moves storage, it decides nothing about the domain except validation (§6.3), which it does by calling the other
  contexts' pure validators and the domain.
- `03-architecture` (§ application core, §4 tournament tables, §3.2 wording) and `07-observability` (new codes, new
  `info` events) change in the same commits as the code.

## 4. Persistence

### 4.1 Records

| Record | Fields (besides `id`, `version`, `createdAt`, `updatedAt`) | Owner | Level |
|---|---|---|---|
| `Tournament` | `leagueId`, `name` (1–60, trimmed), `startsOn`, `endsOn` (`YYYY-MM-DD` \| null; `endsOn ≥ startsOn`), `rated`, `plan: TournamentPlan` (stage ids, format ids, configs, advancement — validated by the domain), `status` (`draft` \| `drawn` \| `cancelled`), `draw: { method: 'rating' \| 'manual' \| 'random', seed: string, at } \| null` (set by the draw), `createdBy: PlayerId` | tournaments | 0 |
| `TournamentEntry` | `tournamentId`, `playerId`, `seed: number \| null` (null in draft), `withdrawnAt: number \| null` | tournaments | 0 |
| `Match` (changed) | + `tournament: { tournamentId, fixtureId } \| null`; `status` gains `voided` | matches | 0/1 |
| `TournamentHistory` | key `tournamentId`: `version` — bumped by every change to a match linked to the tournament | matches | 0 |

- "Finished" is **not** stored: a drawn tournament is complete when its projection says so (`complete`). `cancelled`
  is stored because it is a decision, not a derivation.
- `TournamentHistory` mirrors `LeagueHistory` (4a §5.1): owned by `matches`, so finishing a tournament match never
  writes a record `tournaments` owns, and a tournament settings edit cannot conflict with a match.
- **Unique:** one entry per `[tournamentId, playerId]`; one non-voided, non-deleted match per
  `[tournamentId, fixtureId]` is a rule of the commands (checked on read, guarded by `expect` on `TournamentHistory`).
- A voided match keeps everything it had (events, outcome if any); `voided` excludes it from the rating (exactly like
  `deletedAt`: `countsForRating` treats it so, voiding a match that counted bumps `LeagueHistory` in the same change
  set, the 4a invariants and rating oracle follow) and from the tournament's results.
- **Statuses of a linked match and their fixture** (4a meanings kept): `finished` → its outcome is the fixture's
  result; `abandoned` with an outcome (retired, walkover, disqualified — ended by `match.abandoned`) → that outcome is
  the result; `abandoned` without an outcome (reason `other`) or `voided` or deleted → no result, the fixture is pending
  again and may get a new match; `live` → the fixture is occupied (`FIXTURE_HAS_MATCH`), no result yet.

### 4.2 The tournament version and the read path

- The **tournament version** (for views, caches and concurrency) is the pair
  `(Tournament.version, TournamentHistory.version)`; views return it as one string `"<t>.<h>"`. Every command that
  changes the projection bumps one of them: match changes bump `TournamentHistory`; entry changes (`addEntry`,
  `removeEntry`, `withdraw`) also `put` the `Tournament` record, so the version moves although the change is in
  `TournamentEntry`.
- **Read path** (`tournaments/project.ts`, used by queries and commands): read the tournament, its entries and its
  linked matches → build `ProjectionInput` → `projectTournament` (domain) → a view. Inputs:
  - `entries`: `SeededEntry[]` from the entries' `seed`, `entryId = playerId`, sorted by seed;
  - `seed`: `Tournament.draw.seed`;
  - `results`: the outcomes of linked matches that have a result (§4.1 statuses), in a deterministic order — by stage
    order, then fixture round, then fixture id — never in storage or finish-time order, so the projection does not
    depend on when results arrived;
  - `withdrawn`: the withdrawn entries with `withdrawnAt` (new domain input, §5.4).
- A projection error on stored data (it cannot happen through the commands) is `STORAGE_CORRUPTED` with the
  tournament id and the domain code, never a silent partial view.

### 4.3 IndexedDB schema v2 (LM-3)

- `MIGRATIONS[1]` (v1 → v2): create `tournament` (index `byLeague`), `tournamentEntry` (`byTournament`, unique
  `byTournamentPlayer`), `tournamentHistory`; add to `match` the index `byTournament` on
  `['tournament.tournamentId', 'tournament.fixtureId']` (records with `tournament: null` are not indexed); **rewrite
  every existing match record** with `tournament: null` (a cursor in the `versionchange` transaction; `version` and
  `updatedAt` unchanged: the data is the same).
- The record schemas of 4a stay strict, so a v1 match read by v2 code without the rewrite fails `STORAGE_CORRUPTED` —
  the migration test proves the rewrite: a v1 database built by `MIGRATIONS[0]` with players, a league, live and
  after-the-fact matches, upgraded to v2, reads back equal plus `tournament: null`; the 4a journeys pass on it.
- The in-memory store has no schema versions; it gains the new kinds and indexes.

## 5. Tournaments

### 5.1 Lifecycle

```
draft ──draw──▶ drawn ──(projection complete)──▶ "complete" (derived)
  ▲               │
  └──undoDraw─────┤ (only while no linked match exists, even a voided or deleted one)
                  └──cancel──▶ cancelled
draft ──delete──▶ (gone)
```

- **Draft:** everything editable — name, dates, `rated`, plan, entries. Entries are active members of the league.
- **Draw** fixes the field: entries get seeds, `draw` is set, the plan and entries become read-only. The projection
  is checked to initialize (so `PLAN_INVALID`/`ENTRIES_INVALID` with `stageId` surface at the draw, not later).
- **Undo draw** (owner's option C): back to draft, seeds and `draw` cleared — allowed only while the tournament has no
  linked match at all.
- **Cancel:** a drawn tournament stops; its finished matches stay in history (and in the rating when rated); a live
  linked match is set `voided`. A cancelled tournament still shows its last projection, read-only.
- **Delete:** a draft only (it has no matches).

### 5.2 Use cases

Every row: happy path + each listed failure as its own test (06 §5). All commands take `ctx.actor`; no policies in
local mode (4a §4). Commands that change a tournament `expect`/`put` with the versions they read.

| Use case | Does | Fails with |
|---|---|---|
| `tournaments.create` | draft in a league (TR-1): name, dates, rated, plan (validated by the domain) | `LEAGUE_NOT_FOUND`, `VALIDATION_FAILED`, `PLAN_INVALID` |
| `tournaments.update` | draft: name, dates, rated, plan | `TOURNAMENT_NOT_FOUND`, `TOURNAMENT_NOT_DRAFT`, `PLAN_INVALID`, `CONCURRENT_MODIFICATION` |
| `tournaments.addEntry` / `removeEntry` | draft: an active league member in or out (TR-2, organizer only) | `TOURNAMENT_NOT_DRAFT`, `NOT_A_MEMBER`, `ALREADY_ENTERED`, `NOT_ENTERED` |
| `tournaments.draw` | TR-3: `method: 'rating'` (current league ratings; a player without rated matches has the league's start rating) \| `'manual'` (`order`: every entry once) \| `'random'`; the seed is a fresh id from `IdGenerator` (UUIDv7, random bits); stores seeds and `draw` | `TOURNAMENT_NOT_DRAFT`, `ENTRIES_INVALID` (too few for the plan; manual order not a permutation), `PLAN_INVALID` |
| `tournaments.undoDraw` | §5.1 | `TOURNAMENT_NOT_DRAWN`, `TOURNAMENT_HAS_MATCHES` |
| `tournaments.cancel` / `delete` | §5.1 | `TOURNAMENT_NOT_DRAWN` / `TOURNAMENT_NOT_DRAFT` |
| `tournaments.startMatch` | TR-8: a live match for a **pending** fixture: players from the projection, rules from the stage (`format.matchRules(config)`, §8), `rated` from the tournament, link set; `matches.appendEvents` then scores it unchanged. Entered players need not be active league members any more: the field froze at the draw, and leaving the league mid-tournament is not a withdrawal (my call) | `TOURNAMENT_NOT_DRAWN`, `FIXTURE_NOT_READY` (unknown, waiting, bye, done, or a side withdrawn), `FIXTURE_HAS_MATCH` |
| `tournaments.recordResult` | after-the-fact result for a pending fixture (TR-10 kinds incl. walkover, retirement, disqualification), MT-7 confirmation | as `startMatch` + `RESULT_INVALID`, `CONFIRMATION_REQUIRED` |
| `tournaments.voidMatch` | a live linked match started by mistake → `voided`; the fixture is pending again (named so as not to clash with the 4a `abandoned` status) | `MATCH_NOT_LIVE`, `MATCH_NOT_FOUND` |
| `tournaments.correctResult` | TR-11, §5.3 | `MATCH_NOT_FINISHED`, `RESULT_INVALID`, `CONFIRMATION_REQUIRED`, `CORRECTION_AFFECTS_BRACKET` |
| `tournaments.withdraw` | TR-10 + owner's option A, §5.4 | `TOURNAMENT_NOT_DRAWN`, `NOT_ENTERED`, `ALREADY_WITHDRAWN` |
| `tournaments.list` | tournaments of a league with status, complete flag and version | `LEAGUE_NOT_FOUND` |
| `tournaments.get` | §5.5 view | `TOURNAMENT_NOT_FOUND` |

**Changes to `matches` (4a):** the draft builders for a linked match skip the active-membership check (above); `correctResult`, `delete` and `setRated` on a linked match → `MATCH_MANAGED_BY_TOURNAMENT`;
`appendEvents` on a voided match → `MATCH_NOT_LIVE`; every command that changes a linked match bumps its
`TournamentHistory` in the same change set (as it bumps `LeagueHistory` for a rated one); `matches.list` shows linked
matches with their link (MT-5: tournament matches are part of league history); `voided` matches are listed with that
status and never rated.

### 5.3 Corrections (TR-11)

1. Read the tournament, entries, linked matches; build the current input (§4.2).
2. `simulateCorrection({ …input, correction, started })`, where `started` = fixtures whose linked match is live,
   finished or abandoned with an outcome (not voided, deleted or abandoned without an outcome), the corrected fixture
   excluded; `withdrawn` as in the read path.
3. `voided` empty → correct the match like `matches.correctResult` does (after-the-fact: replace outcome; live:
   append `result.corrected`), bump histories, commit.
4. `voided` not empty and the input has no `confirmVoided` → `CORRECTION_AFFECTS_BRACKET` with
   `details.voided: FixtureId[]` and their match ids (every voided fixture has a match, §5.4). With `confirmVoided` → it must equal the simulated list exactly
   (else `CORRECTION_AFFECTS_BRACKET` again with the new list — a confirmation given against an older state never
   voids something the organizer did not see); then the correction plus every listed match → `voided` (a live one
   too: its scorer gets `MATCH_NOT_LIVE` on the next append) in one commit.
5. `ignoredStarted` from the domain is logged at `warn tournament.correction.ignored_started` (never silent).

### 5.4 Withdrawal (owner's option A)

- `withdraw` sets `withdrawnAt` on the entry (and bumps `Tournament`, §4.2). No match is written: the walkovers are
  **derived**, because the knockout fixtures a withdrawn player would reach do not exist yet when they withdraw.
- **The derivation is a domain rule** (TR-10 is an ITTF rule; a copy in the core would be an anti-goal): the pipeline
  gets an optional input `withdrawn: readonly { entryId, at }[]` in `ProjectionInput`, used by both
  `projectTournament` and `simulateCorrection`, so a correction simulates exactly what the read path will show. After
  applying the given results, every pending fixture with no given result and a withdrawn side gets `walkover` for the
  other side, repeated until none is added (a walkover can make the next fixture pending). Both sides withdrawn → the
  side that withdrew later wins; same instant → the better seed (my call: the domain has no double walkover; this is
  deterministic and explainable). The projection marks those fixtures `derived: true`; a fixture with a given result
  is never overridden (a match the organizer recorded wins over the derivation). `simulateCorrection` never lists a
  fixture in `voided` for a derived result — there is no match to void — only fixtures with a given result or in
  `started`. Covered by new domain vectors.
- A live match of the withdrawing player is not touched: the organizer finishes it (e.g. as a retirement) or abandons
  it (`voidMatch`), and the derivation then applies.
- No undo of a withdrawal in 4b (my call): undoing it after derived walkovers were followed by real matches is a
  correction with voids; the UI asks for confirmation before `withdraw`.
- Derived walkovers are not rated (TR-10) and appear in the view marked `derived: true`.

### 5.5 The tournament view

`TournamentView` (contracts) — everything the Phase 6 screens need, no I/O behind it:
`id`, `leagueId`, `name`, dates, `rated`, `status`, `complete`, `version`, `plan` (stage ids, formats, configs),
`entries` (player id, seed, withdrawn), and per stage: fixtures (id, round, group, sides as player ids or slot labels
from `aSlot`/`bSlot`, status, outcome, linked match id and its status, `derived`), `pending` (= "next matches", TR-8),
standings (with `provisional: true` on a row decided by lot while its group is incomplete — carry-over), `drawNotes`;
plus `finalStandings` when complete. Display names are not in the view (the client joins players, as for matches).

## 6. Export and import (LM-5)

### 6.1 The file

```jsonc
{
  "format": "edgepong-export",
  "formatVersion": 1,
  "exportedAt": 1764927000000,           // epoch ms, from Clock
  "app": { "storageVersion": 2 },        // informational
  "records": {
    "player": [...], "localProfile": [...], "league": [...], "membership": [...],
    "match": [...], "matchEvent": [...], "tournament": [...], "tournamentEntry": [...]
  }
}
```

- **Level 0 only**, records exactly as stored (all fields incl. `version` and timestamps). Not exported:
  `leagueHistory`, `tournamentHistory`, `ratingEntry`, `ratingStanding`, `ratingState` — import rebuilds them. The
  history counters (§4.1 lists them at level 0 because they are not derivable, but they carry no user data) are
  rebuilt **forward**: each gets the device's current value for that id (0 if none) + 1, so a view version seen before
  the import is never reused for different data. The Phase 6 client also drops its view caches after an import. A
  live match's `status`/`outcome` (level 1) are exported as stored and checked on import.
- `contracts` holds `ExportFile` (strict). The core returns the object; serializing and saving it is the client's
  job (Phase 6). Not encrypted: it holds no secrets (unlike the AUTH-6 recovery file); the UI says it holds names
  and results.
- **File migrations:** `formatVersion` is independent of the IndexedDB version. `data/file-migrations.ts` holds an
  ordered list `fileMigrations[n]: (v_n) → v_(n+1)` (empty in 4b, with the runner and a synthetic test, as 4a did for
  IndexedDB); a newer `formatVersion` than the code → `IMPORT_VERSION_UNSUPPORTED`.

### 6.2 Use cases

| Use case | Does | Fails with |
|---|---|---|
| `data.export` (query) | one consistent `Store.read` snapshot of every level-0 kind → `ExportFile` | — |
| `data.inspectImport` (query) | parses and fully validates a file (§6.3) without writing; returns a summary: per-kind counts and `exportedAt` of the file, the same counts on the device, the file's "me" player | `IMPORT_INVALID`, `IMPORT_VERSION_UNSUPPORTED` |
| `data.import` | `{ file, confirmed: true }`: validates again (the device may have changed since inspect), then `Store.replaceAll` in one transaction, then `rating.refresh({ full: true })` per league; returns the summary | as above + `CONFIRMATION_REQUIRED` |

- Logged: `info data.exported` / `info data.imported` with counts only (07 §4: no names).
- After an import, "me" is the file's `LocalProfile` (the device takes the file's identity — a copy of the other
  device).

### 6.3 Validation (all before any write)

1. Envelope and `formatVersion` → migrate to the current file version.
2. Every record with its record schema (the same `RECORD_SCHEMAS` the IndexedDB store reads with).
3. Uniqueness: ids per kind; `membership [leagueId, playerId]`; `tournamentEntry [tournamentId, playerId]`;
   `matchEvent` `eventId` and `[matchId, seq]`; at most one `localProfile`.
4. References: every id a record names exists (membership → league, player; match → league, players, tournament;
   event → match; entry → tournament, player; profile → player); match players are members of its league.
5. Derived consistency: each match's event log is gapless from 1 and re-folds (`foldMatch`) to the stored
   `status`/`outcome` for a live-mode match; each drawn tournament projects without error and every linked match
   points at a fixture of its projection; at most one active match per fixture. A tournament match's players must have
   a membership in its league (active or removed), a non-tournament match's players any membership too (4a allows
   removing a member who has matches).
- The first problem → `IMPORT_INVALID { step, kind, id?, path? }` (ids and paths, never values — 07 §4).

### 6.4 `Store.replaceAll`

A new `Store` method `replaceAll(records: Readonly<Partial<Record<RecordKind, readonly AnyRecord[]>>>): Promise<void>`:
deletes every record of every kind and writes the given ones, in one transaction (IndexedDB: one `readwrite`
transaction over all object stores; in-memory: one swap). It bypasses `expectedVersion` (it is not a command over
current data) but keeps the unique indexes (a clash aborts everything with `STORAGE_CORRUPTED`, which validation makes
unreachable). Store contract suite: replaces all kinds; atomic on a failing write; readers see the new data at once;
a concurrent `commit` either lands before (and is wiped) or after.

## 7. Contracts and errors

- `contracts/app-core/tournaments.ts` (inputs, `TournamentView`, `TournamentPlan` schema matching the domain type —
  compile-time compatibility tests as in 4a §4.1), `contracts/app-core/data.ts` (`ExportFile`, `ImportSummary`).
- New catalog codes (and `07` §2 in the same commit): `TOURNAMENT_NOT_FOUND`, `TOURNAMENT_NOT_DRAFT`,
  `TOURNAMENT_NOT_DRAWN`, `TOURNAMENT_HAS_MATCHES`, `ALREADY_ENTERED`, `NOT_ENTERED`, `ALREADY_WITHDRAWN`,
  `PLAN_INVALID`, `ENTRIES_INVALID`, `FIXTURE_NOT_READY`, `FIXTURE_HAS_MATCH`, `MATCH_MANAGED_BY_TOURNAMENT`,
  `CORRECTION_AFFECTS_BRACKET`, `IMPORT_INVALID`, `IMPORT_VERSION_UNSUPPORTED`. `details` typed per code (4a §4.2).
- New `info` events: `tournament.created`, `tournament.drawn`, `tournament.draw_undone`, `tournament.cancelled`,
  `tournament.withdrawal`, `tournament.corrected` (with `voidedCount`), `match.voided`, `data.exported`,
  `data.imported`.

## 8. Phase 3 and 4a carry-over handled in 4b

| Item | Resolution |
|---|---|
| Readonly public tournament types | every exported type of `@edgepong/domain/tournament` uses `readonly` fields and arrays |
| No `Map`/`Set` in public I/O | `CorrectionInput.started` becomes `readonly FixtureId[]` |
| Seeding results depend on input order | `app-core` sorts entries by `playerId` before calling a seeding function, so the same field gives the same draw whatever order they were added in; the domain documents it |
| `stageId` in pipeline initialize errors | the pipeline adds `stageId` to a format's `initialize` error details |
| Provisional group lots | `Standing` gains `provisional` (lot decided while the group is incomplete); shown in the view |
| Typed `DomainError.details` for tournament codes | as 4a did for scoring/rating |
| Stage match rules without a `switch` | `TournamentFormat` gains `matchRules(config): MatchRules` (both formats return `config.rules`); `validatePlan` is exported (the core validates a draft plan with it) |
| Derived walkovers | `ProjectionInput.withdrawn` and the derivation of §5.4 in the pipeline, used by `projectTournament` and `simulateCorrection`; new vectors |
| Narrow the public API | `drawBracket`, `bracketSize`, `KnockoutDraw`, format state types leave the public exports (internal + tests) unless the core needs them |
| 4a PR deferred "4b" items | 60 s seed budget; `located()` AssertionError; `EVENT_REJECTED { atIndex: 0 }` on a corrupt fold; the duplicated `stored()` helper; coverage of `testing/`; the `fromZod` note on `z.record` paths |

Every domain change keeps the domain's coverage and vectors green; a changed vector stops the work for the owner.

## 9. Testing

- TDD per 06 §5; `FakeClock`, `SequentialIds`; deterministic.
- **Use-case tests** per §5.2 and §6.2 row, against the in-memory store.
- **Store contract suite** gains the new kinds, indexes and `replaceAll`; both stores run it.
- **Journeys** (both stores): J4 local (create → 12 entries → draw by Elo → group matches live and after the fact →
  top 2 → 8-draw with byes → a correction in a finished group that changes a qualifier and voids a started knockout
  match, first rejected then confirmed → a withdrawal with derived walkovers → final standings, rated matches in the
  leaderboard, walkovers not); J9 tail (export → import into a fresh store → every query of every context equals the
  original; import over a store with other data → only the file's data remains; a file with one broken reference →
  `IMPORT_INVALID` and the device unchanged).
- **Invariants** (4a §5.4 suite extended): after every random step, `tournaments.get` equals a direct
  `projectTournament` over the stored inputs; export → import round-trips to equal level 0 and equal rebuilt levels.
- **Migration test:** v1 database with data → v2 (§4.3).
- **Benchmark** (informational, like 4a): `tournaments.get` for the measured worst case (64 players, groups of 5,
  top 3, byes, 6 separation clubs, all matches played) on the in-memory store; reference < 50 ms on CI hardware.
- Coverage ≥ 90% for `app-core` and `storage-indexeddb`.

## 10. Left to the builder

- Exact schema and view shapes, file names within §3, index names, error `details` shapes beyond §5.3/§6.3.
- How `tournaments` gets current ratings for seeding (a port `rating` implements, as `matches` implements one for
  `rating`).
- The order of tasks; suggested: domain carry-over → `matches` changes + IDB v2 → tournaments → data → journeys.

## 11. Calls made in this design (for the owner to check)

1. Entries are league players with `entryId = playerId`; no separate "club" separation key (groups separate in the
   knockout already).
2. Walkovers of a withdrawn entry are derived, not stored; both sides withdrawn → the later one to withdraw wins;
   no undo of a withdrawal (§5.4).
3. The draw seed is a fresh UUIDv7 from `IdGenerator`: no new randomness port.
4. Undo draw only while the tournament has no linked match at all, even a voided one (§5.1).
5. A correction confirmation must name exactly the fixtures the core would void now (§5.3).
6. Cancel voids live linked matches and keeps finished ones (rated if the tournament is rated).
7. `03 §4` tournament tables become `tournaments`, `tournament_entries` (+ the match link); stages, groups and
   fixtures are not stored — they contradicted "tournaments are a projection" (03 §3.2) and the Phase 3 review.
8. Import replaces "me" with the file's profile; the file is not encrypted.
9. `data` is the one context that reads and writes every kind directly (§3).
10. Linked-match statuses keep their 4a meaning; an abandoned match with an outcome counts for the fixture, without
    one (and a voided one) frees the fixture; `voided` counts for the rating like deleted (§4.1).
11. The withdrawal derivation lives in the domain pipeline, so corrections and the read path agree (§5.4).
12. Entered players keep playing after leaving the league (§5.2); import history counters move forward (§6.1).
