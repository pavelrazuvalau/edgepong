# Phase 4a — application core: players, leagues, matches, rating (design)

- **Date:** 2026-12-04 · **Phase:** 4a of the roadmap ([02-prd §7](../02-prd.md#7-implementation-roadmap))
- **Relies on:** [ADR-0011](../adr/0011-local-mode-and-shared-app-core.md) (local mode, shared app core),
  [ADR-0012](../adr/0012-players-separate-from-accounts.md) (players separate from accounts),
  [ADR-0006](../adr/0006-realtime-event-sourced-match.md) (event-sourced match), [ADR-0008](../adr/0008-elo-as-projection.md) (Elo as a projection)
- **Requirements (local parts):** LM-1, LM-2, LM-3; LG-1, LG-4, LG-9; MT-1, MT-2, MT-3, MT-4, MT-5, MT-7;
  RT-1, RT-2, RT-3 (without the chart); LV-1, LV-2, LV-9 at core level
- **Phase 4b (separate spec):** tournaments (TR-*) and export/import (LM-5)

## 1. Intent

The owner wants to use EdgePong without a server — on the APK or the local Node.js web server — with the same leagues,
players, matches, live scoring and rating the online mode will have. Phase 6 (local client) must be **only UI** over a
finished, tested core; Phase 8 (server) must wrap **the same core** with HTTP/WS, auth and Drizzle. Phase 4a builds that
core for everything except tournaments and export/import, plus its IndexedDB storage.

**Success:** the local parts of journeys J2 (live match → Elo change), J3 (result after the fact) and J8 (one player in
two leagues, separate ratings) pass as core-level tests against both the in-memory and the IndexedDB store; app core
coverage ≥ 90%.

### Goals

- A framework-free `packages/app-core`: use cases (commands/queries) and ports for players, leagues, matches, rating.
- `packages/storage-indexeddb`: the IndexedDB store with versioned schema migrations.
- One store contract test suite that both stores pass.
- The Phase 3 review carry-over that concerns scoring and rating (§9).

### Non-goals (this phase)

- Tournaments, export/import (4b). UI, PWA, APK, the local Node.js server (Phase 6). `navigator.storage.persist()`
  (LM-4) — a client concern in Phase 6.
- Server modules, Drizzle adapter, auth, roles and policies, invites, binding a player to an account, notifications,
  disputes (MT-6), scorer lease and outbox (Phases 7–9).

### Anti-goals (a failure even if it "works")

- Anything in `app-core` that only one mode can use: no browser API, no Node API, no framework, no account concept.
- A second copy of a rule that `@edgepong/domain` already decides.
- Rating that can silently disagree with history (a lost update, a different Δ on another JS engine).

## 2. Approaches (decided)

**Package layout** — chosen by the owner: **A**.

| | Layout | Outcome |
|---|---|---|
| **A** ✔ | `app-core` (use cases, ports, in-memory store, contract tests) + separate `storage-indexeddb` | the "no browser API" boundary of ADR-0011 is a plain depcruise rule; Phase 6 imports the package; one more package |
| B | IndexedDB adapter as a subpath of `app-core` | needs an exception to ADR-0011; `fake-indexeddb` lands in core's dependencies |
| C | adapter inside `apps/web/src/shared/storage` | Phase 4 writes client code; contract tests split across two projects |

**Phase split** — chosen by the owner: 4a (this spec) and 4b (tournaments, export/import), each with its own spec,
plan and PR.

**Persistence pattern** — my call, forced by the two storage engines: IndexedDB auto-commits a transaction once no
request is pending (an `await` on anything else ends it); `better-sqlite3` (server) runs transactions synchronously. So
a use case never holds a transaction open: it **reads** through async ports, **decides** with pure code, and **commits**
one change set that the store applies atomically (§5.2).

## 3. Packages and boundaries

```mermaid
graph LR
  core[packages/app-core] --> domain
  core --> contracts
  idb[packages/storage-indexeddb] --> core
  idb --> contracts
  web[apps/web, Phase 6] --> core
  web --> idb
  server[apps/server, Phase 8] --> core
```

| Package | May import | Must not |
|---|---|---|
| `@edgepong/app-core` | `@edgepong/domain`, `@edgepong/contracts`, `zod`; `src/testing/**` also `vitest` | browser/DOM globals, Node built-ins, `@nestjs/*`, `drizzle-orm`, React, any other package |
| `@edgepong/storage-indexeddb` | `@edgepong/app-core`, `@edgepong/contracts`; dev: `fake-indexeddb`, `vitest` | Node built-ins in `src/` (spec files may), React |

- New depcruise rules `pkg-app-core-deps` and `pkg-storage-indexeddb-deps` in the style of `pkg-contracts-zod-only`;
  `app-core` joins `pkg-no-node-builtins`. "No browser globals" is enforced with ESLint `no-restricted-globals`
  (`window`, `document`, `indexedDB`, `navigator`, `localStorage`, `crypto`) for `packages/app-core/src`.
- Each new rule gets a fixture in `tools/arch-tests` (a violating import is reported).
- `app-core` entry points: `@edgepong/app-core` (composition and public use cases) and `@edgepong/app-core/testing`
  (in-memory store, fakes, store contract suite). `vitest` is an optional `peerDependency` used only by `testing`;
  the production entry never imports it (a depcruise rule: only `src/testing/**` may import `vitest`).
- `01-stack` (shared code share) and `03-architecture` (package graph, a new §"Application core") are updated in the
  same commits as the packages; `06 §5` gets rows for app core and storage tests.

## 4. Inside `app-core`

```
packages/app-core/src/
├─ shared/            ids (LeagueId, MembershipId, EventId + parsers), Clock, IdGenerator, AppCoreError, ChangeSet,
│                     Store port, event dispatch
├─ players/           commands/, queries/, player.ts (entity + invariants), ports
├─ leagues/           commands/, queries/, league.ts, membership.ts, ports
├─ matches/           commands/, queries/, match.ts, match-history.ts, ports
├─ rating/            commands/, queries/, rating-projection.ts, ports
├─ composition.ts     createAppCore({ store, clock, ids }) → the use-case facade
├─ index.ts
└─ testing/           in-memory store, FakeClock, SequentialIds, store contract suite, journey helpers
```

- **Contexts mirror the future server modules** (`players`, `leagues`, `matches`, `rating`). A context imports another
  only through its `index.ts`; no cycles (depcruise `no-circular` already covers packages). `matches` reads
  memberships through a port that `leagues` implements; `rating` reads match history through a port `matches`
  implements — the same direction as 03 §3.2.
- **One command/query per file** (06 hard rule). Each use case is a function `(deps) => (input: unknown) =>
  Promise<Result<Output, AppCoreError>>`; the input is parsed with its Zod schema from `@edgepong/contracts` first.
- **The acting player, no account concept.** Every command receives `ctx: { actor: PlayerId }` — the player on whose
  behalf it runs (who confirmed a result, who owns a new league). The core never resolves it itself: local mode reads it
  from the `LocalProfile` record (§5.1); the server (Phase 8) from session → account → bound player (ADR-0012). The
  same person is therefore "me" on the phone in local mode and "me" on every device once they use a server. Policies
  (who may do what) are not in 4a: local mode has one owner; the server adds them around commands in Phase 8.
- **One device in local mode.** Local data lives on one device (LM-1). Seeing the same data on a second device (phone
  + web) is what the online mode is for; in between, the 4b export/import moves a copy. Two-way sync between local
  devices is out of scope: it would need conflict resolution that the server makes unnecessary.

### 4.1 Contracts added to `@edgepong/contracts`

- `matches/`: `MatchRules`, `ScoreEvent` (all event types of `domain/scoring/events.ts`, strict: unknown types and
  missing required fields fail — e.g. `expedite.started` requires `ballInPlay`), `MatchOutcome`, `GameScore`.
- Command inputs and query outputs of every use case in §7 (`CreatePlayerInput`, `RecordResultInput`, …, `PlayerView`,
  `MatchView`, `LeaderboardView`, …).
- `contracts` stays zod-only: it does not import `domain`. `app-core` holds **compile-time compatibility tests**
  (`expectTypeOf<z.infer<typeof MatchRules>>().toEqualTypeOf<MatchRules>()` and likewise for events and outcomes), so
  a drift between a schema and the domain type fails `pnpm typecheck`.
- New catalog codes in `ErrorCode` (and `07-observability` §2 in the same commit): `PLAYER_NOT_FOUND`,
  `LEAGUE_NOT_FOUND`, `MATCH_NOT_FOUND`, `NOT_A_MEMBER`, `ALREADY_A_MEMBER`, `SAME_PLAYER`, `MATCH_NOT_LIVE`,
  `MATCH_NOT_FINISHED`, `MATCH_DELETED`, `RESULT_INVALID`, `RULES_INVALID`, `RATING_PARAMS_INVALID`, `EVENT_REJECTED`
  (wraps a domain `ScoringErrorCode` in `details.reason`), `CONFIRMATION_REQUIRED`, `PROFILE_EXISTS`, `CONCURRENT_MODIFICATION`,
  `STORAGE_UNAVAILABLE`, `STORAGE_VERSION_UNSUPPORTED`, `STORAGE_CORRUPTED`.

### 4.2 Errors

- **Expected failures are values:** every use case returns `Result<T, AppCoreError>`; `AppCoreError = { code:
  ErrorCode; details?: … }` with `details` typed per code (a discriminated union, the carry-over "typed details").
  Domain errors are mapped, never re-thrown.
- `CONCURRENT_MODIFICATION` is an expected failure (two tabs, later two requests): returned, never retried by the core.
- **Infrastructure failures throw** a `StorageError` (`STORAGE_UNAVAILABLE`, `STORAGE_VERSION_UNSUPPORTED`,
  `STORAGE_CORRUPTED`) with the original error as `cause`. The core does not catch them; the client (Phase 6) and the
  server's exception filter (Phase 8) map them to the catalog code. Nothing is swallowed.

## 5. Persistence

### 4.3 Logging (added 2026-12-04, owner's decision)

- `CoreDeps` carries a `logger: CoreLogger` port (`debug | info | warn | error(event, fields)`); fields are flat ids,
  codes and numbers. Event keys follow 07 §2 (`^[a-z]+(\.[a-z][a-z_]*)+$`). The server binds it to its pino logger
  (Phase 8), the client to its diagnostics and error reporting (Phase 6, OP-7).
- The use-case runner writes **one line per use case**: success → `debug usecase.completed`; an expected failure →
  `warn usecase.rejected` with `errorCode` and the ids from `details` (`VALIDATION_FAILED` adds issue paths and codes,
  never values); a thrown error → `error usecase.failed` with `errorCode` (the `StorageError` code or `INTERNAL_ERROR`),
  then rethrown. Every line has `useCase` and `durationMs` (from `Clock`).
- Business state changes at `info`: `match.started`, `match.finished`, `match.corrected`, `match.deleted`,
  `league.created`, `rating.refreshed`; an ignored refresh conflict (§5.3) is `info rating.refresh.conflict` — never
  silent.
- No display names, notes, reasons or other free text in fields (07 §4): ids, codes, counts and durations only.

### 5.1 Records

Same names and fields as the future server tables (03 §4), so moving data is a mapping, not a remodel (LM-3).
Every record has `id` (UUIDv7, from the `IdGenerator` port), `version` (integer, starts at 1) and `createdAt`/`updatedAt`
(epoch ms, from `Clock`).

| Record | Fields (besides the common ones) | Owner |
|---|---|---|
| `Player` | `displayName` (1–40 chars, trimmed), `color`, `initials` (1–3 chars), `accountId: null` (ADR-0012; always null in 4a) | players |
| `LocalProfile` | local mode only, singleton: `playerId` of "me" — the source of `ctx.actor` on the device. Not a server table: online, "me" is the account's bound player; moving local data to a server (v1.x) binds the owner's account to this player | players |
| `League` | `name`, `defaultRules: MatchRules`, `rating: { calculator: 'elo', params: EloParams }`, `archivedAt: null` | leagues |
| `Membership` | `leagueId`, `playerId`, `role` (`owner` \| `organizer` \| `player`; local: the `LocalProfile` player is `owner`, others `player`), `removedAt` | leagues |
| `Match` | `leagueId`, `a`, `b` (PlayerId), `rules`, `rated`, `mode` (`live` \| `after-the-fact`), `status` (`live` \| `finished` \| `abandoned`), `outcome: MatchOutcome \| null`, `playedAt`, `confirmation: { by: PlayerId, at } \| null` (MT-7), `deletedAt` | matches |
| `MatchEvent` | `matchId`, `seq` (1…n, gapless), `eventId` (UUIDv7, unique), `event: ScoreEvent`, `recordedAt` | matches |
| `LeagueHistory` | key `leagueId`: `version` — bumped by every change to a rated match of the league | matches |
| `RatingEntry` | per match × player: `before`, `after`, `delta`, `k` | rating |
| `RatingStanding` | per league × player: `rating`, `ratedMatches` | rating |
| `RatingState` | key `leagueId`: `appliedHistoryVersion`, `calculatorParamsHash` | rating |

`LeagueHistory` is its own record owned by `matches` (not a field of `League`), so recording a result never touches a
record `leagues` owns, and a settings edit cannot conflict with a match.

### 5.2 Ports and the change set

```ts
interface Store {
  read<T>(fn: (tx: ReadTx) => Promise<T>): Promise<T>;   // a consistent snapshot
  commit(changes: ChangeSet): Promise<Result<void, ConcurrentModification>>;
}
// ChangeSet = ordered puts/deletes of typed records, each put carries expectedVersion (null for a new record)
```

- Each context declares its **reader** port over `ReadTx` (e.g. `PlayerReader.get(id)`, `MatchReader.listByLeague(…)`)
  and **writes only by adding records to the change set**. Readers are implemented once per store.
- `commit` applies all changes in **one** transaction (IndexedDB: one `readwrite` transaction over the touched object
  stores; in-memory: copy-on-write swap). Before writing it checks every `expectedVersion`; any mismatch aborts the whole
  set and returns `CONCURRENT_MODIFICATION` with the record kinds and ids. A unique-index clash (`eventId`, membership
  `[leagueId, playerId]`) is reported the same way.
- A command reads, decides, then commits; it does no I/O after the commit except dispatching its domain events.

### 5.3 Rating as a projection (RT-2)

- Every match command that changes a **rated** match's effect on the rating (record, correct, delete, finish/abandon a
  live match, toggle `rated`) bumps `LeagueHistory.version` in its own change set and emits a domain event
  (`MatchFinished`, `MatchCorrected`, `MatchDeleted`).
- **`rating.refresh(leagueId)`** (command) recomputes the league from its history when
  `RatingState.appliedHistoryVersion < LeagueHistory.version` or the params hash changed, and commits entries,
  standings and the new `RatingState` with `expectedVersion` on `RatingState`. The composition root dispatches it after
  the match commands' events (in-process, after commit). If it loses a race, it returns `CONCURRENT_MODIFICATION`; the
  other writer's refresh is as good.
- **Queries never write.** `leaderboard` and `ratingHistory` read the projection; when it is stale (versions differ),
  the query recomputes in memory from history and returns that result, flagged `fresh: false` in its view. So a lost
  refresh never shows a wrong rating, and the next refresh persists it.
- Recomputation is full per league from the earliest match (domain `recompute`); the 10,000-match target (02 §5) is a
  benchmark of the in-memory path (`*.bench.ts`, informational), not a CI gate on IndexedDB.

### 5.4 Source of truth, derived levels and integrity

| Level | What | Kind | How it stays right |
|---|---|---|---|
| **0 — truth** | `Player`, `League`, `Membership`; `MatchEvent` log of a live match; `Match` rules, players, `rated`, `confirmation`, and the outcome **as entered** for an after-the-fact match | stored, authoritative | append-only event log: `seq` gapless, `eventId` unique, an event is never updated or deleted (a correction is a new `result.corrected` event); the store rejects a put over an existing event (contract test). Records are schema-checked on read (`STORAGE_CORRUPTED`) |
| **1 — denormalized** | `Match.status` and `outcome` of a live match | stored cache of `foldMatch(rules, events)` | written in the **same commit** as the events that produce it, so it cannot lag; `matches.verify` re-folds and compares |
| **2 — projection** | `RatingEntry`, `RatingStanding`, `RatingState` | stored cache of `recompute(level 0/1 rated matches, league params)` | watermark: `LeagueHistory.version` vs `RatingState.appliedHistoryVersion` + params hash → staleness is detected, never guessed (§5.3); fully rebuildable at any time by `rating.refresh({ full: true })` |
| **3 — views** | query results; a client-side cache in Phase 6 | memory only | keyed by `LeagueHistory.version`: a new version invalidates them |

- **Rule:** a level is computed only from the levels above it; nothing below level 0 is ever an input to a decision
  (a command reads ratings only to show them, never to decide a match).
- **Rebuild beats repair:** levels 1–2 can be deleted and rebuilt from level 0 with the same result (deterministic
  fold and Elo, §8). The 4b export carries level 0 only; import rebuilds levels 1–2. Phase 8 maps
  `rating:recompute` (03 §3) onto `rating.refresh({ full: true })`.
- **Integrity is proven by tests:** an invariant suite runs seeded random command sequences (domain `seededRandom`,
  fixed seeds) against both stores and asserts after every step: (1) every live match's stored outcome equals a
  re-fold of its events; (2) after `rating.refresh`, the stored projection equals a full recompute from level 0;
  (3) a stale projection is reported as such by queries and their in-memory result equals the full recompute.
- `matches.verify(leagueId)` and `rating.verify(leagueId)` are queries that recompute and report mismatches (ids and
  levels) without writing: the hook for a "check data" action in Phase 6 and for `edgepong diag` (OP-8).

### 5.5 IndexedDB (`storage-indexeddb`)

- One database `edgepong`, an object store per record kind, indexes for every reader query (e.g. `matches` by
  `[leagueId, playedAt]`, `matchEvents` by `[matchId, seq]` and unique `eventId`, `memberships` unique
  `[leagueId, playerId]`).
- **Versioned migrations (LM-3):** an ordered list `migrations[n]: (db, tx) => void` applied in `onupgradeneeded`
  from the stored version to the latest. v1 creates everything above. A database newer than the code →
  `STORAGE_VERSION_UNSUPPORTED`; `blocked` (another tab holds an older version) → `STORAGE_UNAVAILABLE` with
  `details.reason: 'blocked'`; on `versionchange` the store closes its connection, so the other tab can upgrade.
- Records are validated with their Zod schemas when read; a record that fails → `STORAGE_CORRUPTED` (never a silent
  skip).
- Tested in Node with `fake-indexeddb`: the store contract suite, the journeys, a v1 → v1 reopen, and a synthetic
  v0 → v1 migration fixture to prove the migration runner. Real-browser runs come with Phase 6 e2e.

## 6. Identifiers

- `PlayerId`, `MatchId` stay brands in `@edgepong/domain`; domain gets **parsers** `parsePlayerId`/`parseMatchId`
  (carry-over: constructors for branded ids) that accept a UUIDv7 string.
- `app-core/shared/ids` adds `LeagueId`, `MembershipId`, `EventId` with the same parser shape. Generation is the
  `IdGenerator` port; tests use `SequentialIds` (deterministic UUIDv7-shaped values). The real UUIDv7 generator and
  `SystemClock` are wired by the environment (client in Phase 6, server in Phase 8) — the core holds no randomness or
  time source of its own.

## 7. Use cases

Every row: happy path + each listed failure as its own test (06 §5).

| Use case | Does | Fails with |
|---|---|---|
| `players.create` | new player (LG-9) | `VALIDATION_FAILED` |
| `players.rename` | display name, color, initials (AUTH-1b equivalent) | `PLAYER_NOT_FOUND`, `VALIDATION_FAILED`, `CONCURRENT_MODIFICATION` |
| `profile.setUp` / `profile.get` (local mode) | first start: creates "me" (a player) and the `LocalProfile`; `get` returns the actor for `ctx` | `VALIDATION_FAILED`, `PROFILE_EXISTS` |
| `players.list` | all players on the device | — |
| `leagues.create` | league + owner membership for `ctx.actor`; default rules `ittf-11` Bo5, `DEFAULT_ELO_PARAMS` (LG-1, RT-1) | `RULES_INVALID`, `RATING_PARAMS_INVALID`, `PLAYER_NOT_FOUND` |
| `leagues.updateSettings` | name, default rules, Elo params; changing params makes the rating stale (params hash) | `LEAGUE_NOT_FOUND`, `RULES_INVALID`, `RATING_PARAMS_INVALID`, `CONCURRENT_MODIFICATION` |
| `leagues.addMember` | add a player; a removed member is **reactivated** (same membership, history and rating continue) | `LEAGUE_NOT_FOUND`, `PLAYER_NOT_FOUND`, `ALREADY_A_MEMBER` |
| `leagues.removeMember` | sets `removedAt`; matches stay (LG-4) | `NOT_A_MEMBER` |
| `leagues.list` / `leagues.members` | — | `LEAGUE_NOT_FOUND` |
| `matches.start` | live match (MT-1): both active members, distinct, rules (league default or given), first server → `match.started` event | `NOT_A_MEMBER`, `SAME_PLAYER`, `RULES_INVALID` |
| `matches.appendEvents` | append `ScoreEvent`s with `eventId`; folded by `foldMatch`; idempotent on `eventId` (a repeated id is acknowledged, not re-applied); on finish/abandon sets status and outcome (LV-1, LV-2, LV-9) | `MATCH_NOT_FOUND`, `MATCH_NOT_LIVE`, `EVENT_REJECTED`, `CONFIRMATION_REQUIRED` (the finishing batch of a match needs `confirmation`, MT-7), `CONCURRENT_MODIFICATION` |
| `matches.recordResult` | after-the-fact result (MT-2, MT-3) validated by `validateOutcome` | `NOT_A_MEMBER`, `SAME_PLAYER`, `RESULT_INVALID`, `CONFIRMATION_REQUIRED` |
| `matches.correctResult` | finished or abandoned match: after-the-fact → replace outcome; live → append `result.corrected`. May change the outcome kind (e.g. played → walkover), which changes ratability (MT-4) | `MATCH_NOT_FINISHED`, `MATCH_DELETED`, `RESULT_INVALID`, `CONFIRMATION_REQUIRED` |
| `matches.setRated` | toggle rated/friendly after the fact (MT-3) | `MATCH_DELETED` |
| `matches.delete` | any status, incl. a live match started by mistake: `deletedAt` set, excluded from history and rating (MT-4) | `MATCH_NOT_FOUND`, `MATCH_DELETED` |
| `matches.get` / `matches.list` | state (folded for live), history by league and by player, filters: player, rated, period (MT-5) | `MATCH_NOT_FOUND` |
| `matches.verify` / `rating.verify` | §5.4: recompute levels 1 / 2 and report mismatches, no writes | `LEAGUE_NOT_FOUND` |
| `rating.refresh` | §5.3; `{ full: true }` ignores the watermark and rebuilds | `LEAGUE_NOT_FOUND`, `CONCURRENT_MODIFICATION` |
| `rating.leaderboard` | standings of members with ≥ 1 rated match, rating and last Δ (RT-3) | `LEAGUE_NOT_FOUND` |
| `rating.playerHistory` | per-match entries of one player in a league (±Δ; data for the Phase 6 chart) | `LEAGUE_NOT_FOUND`, `NOT_A_MEMBER` |

- **MT-7 confirmation:** in 4a every player is an offline player (`accountId: null`), so every result-producing command
  takes `confirmation: { confirmed: true }` and stores `{ by: ctx.actor, at: clock.now() }`. The rule is written as
  "required when either player has no account", so the server reuses it unchanged.
- A live match folds through `foldMatch` on every append (the stored log is the truth, ADR-0006); `matches` stores the
  denormalized outcome for queries, as on the server (03 §4).

## 8. Deterministic Elo (ADR-0011 consequence)

`expectedScore` uses `10 ** (d / 400)`; `Math.pow` is not guaranteed to be correctly rounded, so engines (V8 on
Android/Node, JavaScriptCore in Safari) may differ in the last bit, and `roundHalfAwayFromZero(K·(S − E))` may flip at
a `.5` boundary. Ratings are integers, so `d` is an integer:

- Domain gets a committed table `E9[d]` for `d = 0…2000`: the expected score in units of 10⁻⁹, rounded half away from
  zero, generated once by a script (`scripts/generate-expected-table.ts`, kept with a test that regenerates and
  compares). `E9(−d) = 10⁹ − E9(d)`; `|d| > 2000` is clamped to 2000 (`validateEloParams` caps K at 100, so `K·E < 0.001`
  there: the clamp cannot change a rounded Δ).
- Δ is computed in integers: `roundHalfAwayFromZero(K · (S·10⁹ − E9) / 10⁹)` with the division done as exact integer
  arithmetic (`BigInt` not needed: `100 · 10⁹` fits in a double exactly).
- **Checkpoint:** all existing rating vectors must pass unchanged. If any vector changes, the work stops and the owner
  decides (the change would mean a rating some engine already produced differently) — the vector is never updated
  silently.

## 9. Phase 3 carry-over handled in 4a

| Item | Resolution |
|---|---|
| Narrow the domain's public API (Elo helpers) | `expectedScore`, `kFactor`, `roundHalfAwayFromZero` leave `@edgepong/domain/rating`'s public exports (internal + tests only) |
| Avoid `Map`/`Set` in public I/O | `RecomputeInput.start` and `RecomputeOutput.standings` become `readonly { playerId, rating, ratedMatches }[]` |
| Parse events/outcomes with contracts before folding | `matches` parses every incoming `ScoreEvent`/`MatchOutcome` with the strict schemas (§4.1); the fold never sees malformed input. `expedite.started` without `ballInPlay` is rejected (`VALIDATION_FAILED`) |
| Discriminated union on `status` for `MatchState` | `MatchState` becomes a union on `status` (`not-started` has no server; `finished`/`abandoned` carry `outcome`) |
| Typed `DomainError.details` per code | for the scoring and rating codes; tournament codes in 4b |
| `ratingCalculators` typed for more than Elo | the registry maps calculator id → `RatingCalculator<unknown>` with a typed lookup per id |
| Constructors/parsers for branded ids | §6 |
| Tournament items (readonly types, seeding order, `stageId` in errors, provisional group lots, persist replay inputs) | 4b |

Each change keeps the domain's ≥ 90% coverage and vectors green.

## 10. Testing

- TDD per 06 §5; deterministic: `FakeClock`, `SequentialIds`; Vitest `--sequence.shuffle`.
- **Store contract suite** (`@edgepong/app-core/testing`): `describeStoreContract(name, makeStore)` — every reader,
  commit atomicity (a failing put rolls back the whole set), version conflicts, unique-index conflicts, snapshot
  isolation. Run against the in-memory store (in `app-core`) and the IndexedDB store (in `storage-indexeddb`).
- **Use-case tests:** per §7 row, against the in-memory store.
- **Journey tests** (`describeJourneys(makeStore)`, also in `testing`): J2 local (start live Bo3 → score it with events,
  incl. an undo and a let → finish with confirmation → both see Δ), J3 local (record "3:1, 11-7 9-11 11-5 11-8" →
  counts at once → correct it → rating recomputed), J8 local (one player in two leagues → separate ratings), plus the
  invariant suite of §5.4 and a stale-projection case (refresh lost → leaderboard still right, `fresh: false`). Run against both stores.
- Coverage ≥ 90% for `app-core` (02 §5) and for `storage-indexeddb` (new row in 06 §5).

## 11. Left to the builder

- Exact Zod schema and view shapes, file names within the layout of §4, index names, the in-memory store's internals.
- The order of commits within the plan (domain carry-over and the Elo table first is suggested: later work builds on
  them).

## 12. Calls made in this design (for the owner to check)

1. Persistence pattern read → decide → commit one change set; the core never retries a conflict (§5.2).
2. `LeagueHistory` as its own record; queries never write, they recompute in memory when stale (§5.3).
3. Commands take `ctx.actor` (a player); local mode gets it from `LocalProfile`, the server from the account's bound
   player. No policies in 4a; the server adds them in Phase 8. No sync between local devices (§4).
9. Levels of truth: level 0 stored and append-only, levels 1–2 caches with a detectable staleness and a full rebuild,
   proven by a seeded invariant suite (§5.4).
4. A removed member is reactivated, not duplicated; deletion of a match is soft (`deletedAt`), any status (§7).
5. Elo via a committed integer table; a changed vector stops the work for the owner's decision (§8).
6. Storage failures throw `StorageError` with catalog codes; expected failures are `Result`s (§4.2).
7. `vitest` is an optional peer dependency used only by `@edgepong/app-core/testing` (§3).
8. The 10k-match target is a benchmark, not an IndexedDB CI gate (§5.3).
