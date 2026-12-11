# 03. Architecture

## 1. Principles

1. **Modular monolith.** One process, one deployment, but the code is split into modules along
   bounded contexts. A module could be extracted into a service without rewriting the rest (not a goal).
2. **Hexagonal architecture inside each module:** `domain` ← `application` ← `infrastructure` / `interface`.
   Dependencies point inward only.
3. **Modules talk only through their public API** (`index.ts`: facade + event types) or through
   domain events. Other modules' tables, repositories and internal files are off limits.
4. **Pure shared domain.** Scoring rules, Elo and tournament algorithms live in `packages/domain` with
   no dependencies: they run on the server (authoritative) and on the client (offline scorer).
5. **Contract first.** All DTOs, WS messages and error codes are Zod schemas in `packages/contracts`.
6. **Extension points are strategy registries**, not `switch` statements on types (see §6).
7. **Small files:** one command/query per file; size limits are warnings (see 06-engineering-rules §1).

## 2. Monorepo

```
edgepong/
├─ apps/
│  ├─ server/                 NestJS app (HTTP + WS + serving the SPA)
│  └─ web/                    React + Vite (PWA); Capacitor `android/` arrives in Phase 6, `ios/` later
├─ packages/
│  ├─ domain/                 pure TS: scoring, rating, tournament, shared
│  ├─ app-core/               framework-free use cases + ports (players, leagues, matches, rating); `/testing`, `/in-memory` entries
│  ├─ storage-indexeddb/      the app core's IndexedDB store (local mode)
│  ├─ contracts/              Zod schemas: REST DTOs, WS protocol, error codes
│  ├─ auth-protocol/          canonical payloads for signatures, base64url, protocol versions
│  └─ config/                 shared tsconfig, eslint, vitest presets
├─ tools/
│  └─ arch-tests/             tests of the guard rails themselves (ESLint rules, dependency-cruiser rules) on fixtures
├─ e2e/                       Playwright against the built image over HTTPS
├─ infra/
│  ├─ docker/Dockerfile       multi-stage: build web + server → one image
│  ├─ compose.yml             app only (behind the operator's proxy)
│  ├─ nginx.conf.example      TLS, HTTP → HTTPS, WebSocket upgrade
│  ├─ compose.caddy.yml       optional profile: Caddy with automatic HTTPS
│  ├─ Caddyfile
│  └─ dev/                    mkcert setup for LAN testing, Caddy `tls internal` + compose for e2e
├─ docs/
├─ pnpm-workspace.yaml · turbo.json · .dependency-cruiser.cjs · .nvmrc · CLAUDE.md
```

Package dependency graph (arrow = "may import"):

```mermaid
graph LR
  web[apps/web] --> contracts
  web --> domain
  web --> authp[auth-protocol]
  web --> core
  web -. Phase 6 .-> idb
  server[apps/server] --> contracts
  server --> domain
  server --> authp
  server -. Phase 8 .-> core
  core[app-core] --> domain
  core --> contracts
  core --> zod
  idb[storage-indexeddb] --> core
  idb --> contracts
  idb --> zod
  contracts --> zod((zod))
  authp --> contracts
```

`packages/domain` depends on nothing, not even `zod`. The production code of `packages/app-core` uses no browser,
DOM or Node API and holds no clock or randomness of its own (its spec and bench files may), so the same code runs on the APK, the local web server and (Phase 8) the
server; only its `src/testing/**` (the `@edgepong/app-core/testing` entry) imports `vitest`, an optional peer
dependency. The web client depends on the core from Phase 5: its scorer, summary and new-match slices call the use
cases through `shared/api/core` (`CoreProvider` / `useCore`) and ask `@edgepong/domain` (`foldMatch`) whether an event
ends the match, never deciding a scoring rule itself; the app wires the core over IndexedDB in Phase 6.

### 2.1 Application core (`packages/app-core`)

The use cases of local mode and, from Phase 8, of the server ([ADR-0011](adr/0011-local-mode-and-shared-app-core.md);
design: [Phase 4a spec](specs/2026-12-04-app-core-4a-design.md)).

- **Contexts** `players`, `leagues`, `matches`, `rating`, `tournaments` mirror the future server modules (§3), `data`
  exports and imports all local data; `shared/` is the
  kernel: branded ids (`LeagueId`, `MembershipId`, `EventId`, `TournamentId`), the `Clock` / `IdGenerator` ports, `AppCoreError`
  (typed details per catalog code), `StorageError`, the record catalog and the store port. Every record schema lives
  in the context that owns it and is collected in `shared/records.ts` (`RECORD_SCHEMAS`); `shared/indexes.ts`
  (`INDEXES`) is the one index catalog every store builds (a key path may be dotted, one level into an object
  field: `match.byTournament` on `['tournament.tournamentId', 'tournament.fixtureId']` holds only linked matches,
  since a record whose path meets a missing or null step has no entry — both stores resolve it so). `tournaments/`
  owns `tournament` and `tournamentEntry` (one per `[tournamentId, playerId]`); `matches` owns
  `tournamentHistory` (like `leagueHistory`) and links a match to a fixture by `match.tournament` (null for a
  league match); a match `status` may be `voided` (spec 4b §4.1; a tournament match only, a record-level
  refine), and is then shown and listed as not rated
  (`MatchView.rated` false, the `rated` filter of `matches.list` alike).
- **Read → decide → commit.** A use case reads a consistent snapshot through `Store.read(tx => …)` (awaiting nothing
  but `ReadTx` inside it: an IndexedDB transaction ends at any other await), decides with pure code, and commits one
  immutable `ChangeSet` (an empty one is not committed: e.g. a resent batch of already stored match events; a
  decision with an empty set that still reports events or business log lines is a programming error and throws).
  `Store.commit` applies the set atomically or not at all: each put/remove carries an
  `expectedVersion` (`null` = must not exist; the builder sets the new `version`), and a version mismatch, a
  unique-index clash or a write over an existing match event returns `CONCURRENT_MODIFICATION` naming at least
  the first conflicting record (IndexedDB stops there; callers must not depend on the count). A decision that depends on a record it does not write adds a read check, `expect(kind, id, version)`:
  it writes nothing and fails the commit the same way when the record moved on or is gone (`matches.start` and
  `matches.recordResult` check both memberships, so a concurrent `leagues.removeMember` wins; `matches.appendEvents`
  checks the match record of a batch that does not end it, so a concurrent `matches.delete` wins). Two commands
  that only check a record never conflict with each other. The core never retries it. Readers are written once in the core over `ReadTx`; a store implements only
  `ReadTx` (`get`, `all`, `byIndex`, and `count`, which counts a kind's records without parsing them, so a corrupt
  record counts too), `commit` and `replaceAll`. Storage failures throw `StorageError` (`STORAGE_*`), expected failures are `Result`s.
  `Store.replaceAll(records, within?)` (spec 4b §6.4, the import's only write) deletes every record of every kind and
  writes the given ones (a kind left out ends empty) in one transaction, versions as given (no
  `expectedVersion`). `within` runs exactly once inside that transaction before anything is deleted (awaiting
  only `ReadTx` calls) and returns more records, written after the given ones of their kind: the import reads
  the device and moves its history watermarks forward there. Every record is checked against its schema
  (`invalid-record`), then written in `RECORD_KINDS` order with keys and unique indexes kept (`duplicate-key`):
  either is `STORAGE_CORRUPTED` naming the kind and id, and nothing changes; a failure of `within` is thrown as it
  is, and nothing changes either. A read that started before keeps the old data; a concurrent `commit` lands
  wholly before (`within` sees it, and it is wiped) or after (the in-memory store holds writes while `within`
  runs, as IndexedDB queues them behind its transaction). A read started during the replace sees all the old data
  or all the new — IndexedDB queues it (new), the in-memory store does not hold reads (old) — and callers must not
  depend on which.
- **Levels of truth** (spec §5.4): level 0 — players, leagues, memberships, the append-only match event log, the
  outcome as entered — is the only input to a decision; the stored fold of a live match (level 1) and the rating
  projection (level 2: entries, standings, `ratingState` watermark against `leagueHistory.version`) are caches,
  rebuilt rather than repaired.
- **Match history** (`matches/`): `matches.list` reads one league through `match.byLeague`, or one player across
  every league through the multi-entry `match.byPlayer` (`players: [a, b]`) when only `playerId` is given (MT-5);
  deleted matches are excluded, newest first (`playedAt`, then id, desc), and the cursor is the last match id.
  `matches.correctResult` keeps its `reason` only in a live match's log (`result.corrected`), where it is
  required; a match entered after the fact has no place for it, so there it is optional and not stored.
  `matches.appendEvents` is idempotent on `eventId`: an id stored for the match with the same event (canonical
  JSON) is acknowledged; resent with another event (`conflicting-resend`) or stored for another match (looked up
  in `matchEvent.byEventId`, `duplicate`) it is `VALIDATION_FAILED`, so a scorer never loops on a conflict.
  A deleted match stays a record (`deletedAt`): `matches.get` and every command on it (`appendEvents`,
  `correctResult`, `setRated`, `delete`) return `MATCH_DELETED` ("gone"), never `MATCH_NOT_FOUND` ("never
  existed"); as a `matches.list` cursor it keeps its place.
  A match has two times of play: `playedAt` (a live match's start; the time given for one entered after the fact)
  and `endedAt`, when it reached its outcome — the finishing batch's time for a live match, `playedAt` after the
  fact, null exactly while it has no outcome (a record refine). Corrections and voids keep `endedAt`; a match
  abandoned without an outcome and corrected later ends at its abandonment (`correctedEnd`). `MatchView` carries it.
- **Tournament matches in `matches`** (spec 4b §4.1, §5.2): a linked match (`match.tournament`) is listed with
  its link (MT-5) and changed only through its tournament — `matches.correctResult`, `delete` and `setRated` on it
  are `MATCH_MANAGED_BY_TOURNAMENT` before any other check but not-found/deleted. `matches/index.ts` gives
  `tournaments` what it needs instead: `linkedMatchDraft` (no membership check: the field froze at the draw),
  `startedEvent`, `voidMatch` (`status: 'voided'`, events and outcome kept), `correctLinkedMatch` (the correction
  of `matches.correctResult`, shared through `correction.ts`), `tournamentMatchPort.linked` with `fixtureResult` /
  `occupies` (what a linked match gives its fixture), `tournamentMatchPort.everLinked` (deleted ones too), and
  `bumpTournamentHistory`. Every change to a linked match
  record (its start, the batch that ends it, a correction, a void) bumps `tournamentHistory` in the same change set,
  as a change to a counting match bumps `leagueHistory` (`bumpMatchHistories`); batches that do not end a match do
  not. A voided match counts for nothing (`countsForRating` is false, like a deleted match), takes no events
  (`MATCH_NOT_LIVE`) and no correction; `matches.verify` compares only its outcome with the fold of its log, since
  `voided` is a decision, not a fold result.
- **Tournaments** (`tournaments/`, spec 4b §4.2, §5): only decisions are stored — the tournament (settings, plan,
  `status`, `draw`) and its entries; fixtures, standings and `complete` are projected on every read
  (`project.ts`): the tournament, its entries and its kept linked matches (`tournamentMatchPort.linked`) become
  the domain's `ProjectionInput` — entries by seed (`entryId` = player id), the draw's lot seed, the results
  `fixtureResult` gives in play order (stage, round, fixture id; never storage or finish-time order), each with its
  match's `endedAt` as `at` (when it reached its outcome, kept by corrections; it orders event
  disqualifications, TR-12), the withdrawn entries, and the fixtures a live match occupies — and
  `projectTournament` decides; the view's standing rows carry its `disqualified` flag. A draft has no
  projection; a domain error on stored data throws `STORAGE_CORRUPTED` naming the tournament, the domain code as
  `reason` and the `fixtureId` / `stageId` it names, with the domain refusal as `cause` (named after the code).
  Plans are judged by the domain (`validatePlan` → `PLAN_INVALID` with its details) and stored as given. Only a
  draft changes (`TOURNAMENT_NOT_DRAFT`); an entry change also puts the tournament record, so the view version
  `"<tournament.version>.<tournamentHistory.version or 0>"` moves with every change to the projection's inputs.
  `tournaments.draw` re-checks every entry is an active member (`NOT_A_MEMBER`, a read check each), sorts the
  entries by player id, seeds them with the domain (`seedByRating` / `seedManual` / `seedRandom`,
  `deriveRandom(seed, 'seeding')`, `seed` a fresh `IdGenerator` id stored in `draw`) and requires the projection
  of the draw to initialize (`ENTRIES_INVALID` / `PLAN_INVALID` with the stage). Ratings for seeding come through
  `SeedingRatingsPort` (`tournaments/seeding-ratings.ts`), which `rating` implements (`rating/seeding-port.ts`:
  `currentRatings`, else the league's start rating) — `tournaments` → `rating`, never back. `undoDraw` is refused
  while any match was ever linked, voided or deleted ones too (`tournamentMatchPort.everLinked`,
  `TOURNAMENT_HAS_MATCHES`); `cancel` voids every live linked match (`voidMatch`) and keeps the draw, so a
  cancelled tournament still projects; it is read-only (every `tournaments.*` play, correction and withdrawal
  is `TOURNAMENT_NOT_DRAWN`; `matches.appendEvents` on a match the cancel voided is `MATCH_NOT_LIVE`). Fixtures
  are played through `tournaments.startMatch` (a live linked match; `matches.appendEvents` scores it
  unchanged), `tournaments.recordResult` (after the fact, any outcome kind, MT-7)
  and `tournaments.voidMatch` (a live one started by mistake): `requirePending` admits only a fixture in the
  projection's `pending`, no side out of the event (withdrawn, or event-disqualified per the projection's
  `disqualified` flag: `FIXTURE_NOT_READY` with `reason: 'side-out'`, checked first) and no linked match holding it
  (`FIXTURE_NOT_READY` / `FIXTURE_HAS_MATCH`); the players are its sides — active league membership is not required, the field froze at
  the draw — the rules its stage's (`format.matchRules(config)`), `rated` the tournament's. Each of them puts the
  tournament record at the version read (`touchTournament`) and bumps `tournamentHistory` (the start too), so two
  plays decided from one snapshot conflict, and a play races an undo draw or a cancel to `CONCURRENT_MODIFICATION`
  whichever commits first. `tournaments.correctResult` (TR-11) corrects the match that gives a fixture its result:
  the domain's `simulateCorrection` over the read path's input (`started` = fixtures a linked match holds, the
  corrected one excluded) lists the later fixtures whose matches it voids (`correction-voids.ts`); a non-empty list
  must be confirmed with exactly those fixture ids (`confirmVoided`, a set), else `CORRECTION_AFFECTS_BRACKET` with
  the list as it is now, nothing written. One commit puts the tournament record, voids each listed match (`voidMatch`,
  a live one too) and corrects the match (`correctLinkedMatch`); the watermarks move once per change set.
  `tournaments.withdraw` (TR-10) sets the entry's `withdrawnAt` and puts the tournament record; no match is written —
  the domain derives the walkovers (never rated), and a live match of the entry keeps its fixture until it ends.
- **Export and import** (`data/`, LM-5, spec 4b §6): `data.export` reads the eight level-0 kinds (`EXPORTED_KINDS`:
  players, profile, leagues, memberships, matches, match events, tournaments, entries) in one snapshot into an
  `ExportFile` (`formatVersion` = `CURRENT_FORMAT_VERSION`, the contract's `EXPORT_FORMAT_VERSION`, 1 so far;
  `exportedAt` from the `Clock`, no `app` block: the core does not know the
  store's schema version); histories and the rating projection are not exported. `data.inspectImport` and
  `data.import` validate a file fully before any write (`check-file.ts`): `migrateFile` upgrades an older
  `formatVersion` through `FILE_MIGRATIONS` (empty; `[i]` takes `1 + i` to `2 + i`, independent of the IndexedDB
  version; newer → `IMPORT_VERSION_UNSUPPORTED`), then `validateSnapshot` runs record schemas (`RECORD_SCHEMAS`),
  uniqueness (ids and every unique index of `INDEXES`), references (any membership, a removed one too, for a
  match's players; a linked match in its tournament's league) and derived consistency (gapless logs from 1,
  live-mode folds via `checkStoredFold`, shared with `matches.verify`; entry seeds null in a draft and exactly
  1..n after the draw; each drawn tournament's draw projecting through the read path's `projectFor`; every
  linked match, a deleted one too, on a fixture of it, one active kept match per fixture; then the full projection, each active linked
  match played by its fixture's sides in order). The first problem
  is `IMPORT_INVALID { step, kind, id?, path, reason? }` (a path into the file, never a value; step `derived` names
  why with a closed `ImportDerivedReason`: its own check's, or the fold's or the projection's code). `data.import` needs
  `confirmed: true` (else, `false` included, `CONFIRMATION_REQUIRED`), then calls `Store.replaceAll` with the file's records; its `within` counts the device's
  records (`ReadTx.count`: a corrupt device never blocks the import that replaces it) and rebuilds forward a
  `leagueHistory` for each league and a `tournamentHistory` for each tournament of the file (the device's version
  for the id, or 0, + 1, so a view version seen before is never reused for other data; read in the write's
  transaction, so no commit can land in between; a row that fails its schema restarts at the clock — a history
  version counts changes, far below epoch ms — and is logged `warn data.import.history_unreadable`), then `rating.refresh({ full: true })`
  per league outside that transaction: a refresh that fails (an error value or a throw) leaves the projection
  stale, which queries handle (`fresh: false`), and is logged `warn data.import.refresh_failed`; the import still
  returns its summary (file and prior device counts, the file's "me"). It is built with `defineImport` (the same
  `dispatch` and `usecase.*` lines as `defineCommand`, no events). Nothing of the device survives, a live match
  being scored included: its id is `MATCH_NOT_FOUND` afterwards; the core holds no cache of its own.
- **Rating projection** (`rating/`): `rating` reads match history only through `RatedHistoryPort`, which `matches`
  implements (rated, ratable matches neither deleted nor voided, in `playedAt`, id order, plus `leagueHistory.version`).
  `project(league, history)` is a pure full recompute (`ratingCalculators`); the params hash is the canonical JSON
  of `{ calculator, params }`. `rating.refresh` replaces the league's entries and standings and writes
  `ratingState` with its read version expected (a lost race is `CONCURRENT_MODIFICATION`); when current and not
  `full` it writes nothing. `rating.leaderboard` / `rating.playerHistory` never write: a stale projection is
  recomputed in memory and flagged `fresh: false`. `matches.verify` (level 1: re-fold of live matches) and
  `rating.verify` (level 2: stored projection vs recompute) report mismatches by record kind and id, never write;
  a stale projection is `fresh: false` with only its `ratingState` watermark reported, so staleness never looks
  like corruption (`matches.verify` is always `fresh: true`).
- **Composition** (`composition.ts`): `createAppCore(deps)` binds every use case to one `CoreDeps` and groups them
  by context (`players`, `profile`, `leagues`, `matches`, `rating`, `tournaments` — `create`, `update`, `addEntry`,
  `removeEntry`, `delete`, `draw`, `undoDraw`, `cancel`, `startMatch`, `recordResult`, `voidMatch`, `correctResult`,
  `withdraw`, `list`, `get` — and `data` — `export`, `inspectImport`, `import`). A member returns the command's value;
  the events stay inside: after a successful command with events it runs `rating.refresh` once per league named in
  them (a tournament result or correction too; `data.import` refreshes every imported league itself). A
  command's result reflects its commit, so a caller never retries — and duplicates — a committed write: no refresh
  failure fails the command. A throw (`StorageError` or any other) is logged by the refresh's dispatch as
  `error usecase.failed`; a lost race (`CONCURRENT_MODIFICATION`) is logged `warn rating.refresh.conflict` and not
  retried (the winner may have read an older history); any other error value is a bug, logged `error
  rating.refresh.failed`. The remaining leagues are still refreshed, and the projection stays detectably stale
  (queries recompute, `rating.verify` → `fresh: false`) until the next refresh.
- **Stores:** `createInMemoryStore()` (in `@edgepong/app-core/testing`, copy-on-write, used by the core's own tests;
  also its own entry `@edgepong/app-core/in-memory`, which loads no test runner, for the web catalog's prototype and
  web specs and their helpers in `src/test-utils/` — depcruise `in-memory-only-catalog` keeps it out of the app (the
  rule sees the import resolved into `packages/app-core/dist/`, which the config does not follow but does not
  exclude), and `test-utils-only-specs` keeps those helpers out of app and catalog code)
  and `openIndexedDbStore({ name?, factory? })` in `packages/storage-indexeddb` (local mode; database `edgepong`);
  both pass the same `describeStoreContract` suite, journeys and invariants. The testing entry has
  `describeJourneys` (J2, J3, J8, a lost refresh, MT-5 paging, and 4b's J4 tournament and J9 export/import) and
  `describeInvariants` (seeded random commands, tournament commands included; the levels-of-truth checks of spec
  §5.4 after every step, plus every `tournaments.get` against `projectTournament` over the stored records; at the end
  of a seed an export → import into a new store round-trips level 0 and, after a full refresh, the rebuilt levels; an
  error thrown by a step or a check names the seed, step and command), each taking a store factory.
- **IndexedDB store** (`storage-indexeddb`, spec §5.5): one object store per record kind (key path `id`) with the
  `INDEXES` catalog (`multiEntry`, `unique` as marked); a compound-index prefix is looked up as the key range
  `[prefix] … [prefix, []]`. `read` runs the reader over one `readonly` transaction on every store, each `ReadTx`
  call one request; a reader that awaits anything else finds the transaction ended:
  `STORAGE_UNAVAILABLE { reason: 'transaction-inactive' }`. `commit` runs one `readwrite` transaction over the
  touched stores; the first version mismatch (of a write or a read check), append-only violation or `ConstraintError` (taken id or unique key)
  aborts it and returns `CONCURRENT_MODIFICATION`. Failures are mapped by kind: an infrastructure `DOMException`
  (`UnknownError`, `QuotaExceededError`, `AbortError`, `InvalidStateError`, `TransactionInactiveError`,
  `ReadOnlyError`, `VersionError`) is `STORAGE_UNAVAILABLE` with the cause (`request-failed`, a foreign abort
  `transaction-aborted` with the transaction's own error); a `NotFoundError` (a store or index the code expects is
  missing) is `STORAGE_CORRUPTED { reason: 'schema-mismatch' }`; anything else (`DataError`, `TypeError`, …) is a
  bug and is thrown unchanged (`INTERNAL_ERROR` in the logs). A transaction that already finished cannot be
  aborted: its `InvalidStateError` never replaces the error reported, and a conflict or failure found after it
  committed by itself throws `STORAGE_UNAVAILABLE { reason: 'transaction-finished' }`; any other abort failure is
  `abort-failed`. Every record is parsed with `RECORD_SCHEMAS` when read, when written and before its stored
  version is compared (`STORAGE_CORRUPTED { kind, id }`, never skipped or taken for a conflict; a malformed id is
  reported as `'<invalid>'`; `count` is `IDBObjectStore.count()`, no record read). `replaceAll` parses every given
  record first, then in one `readwrite` transaction over every object store runs `within` (its reads are requests
  of that transaction, its records parsed alike), clears every object store and adds the records; a `ConstraintError` is `STORAGE_CORRUPTED { reason:
  'duplicate-key' }` with it as cause, and any failure aborts the transaction (old data kept) and is mapped as
  for `commit`. Versioned migrations (`MIGRATIONS`, `DB_VERSION` = their count,
  LM-3) run in `onupgradeneeded` from the stored version; a shipped migration is written out, never derived from
  `INDEXES`. v2 (spec 4b §4.3) adds the tournament stores and `match.byTournament`, and rewrites every stored match
  with `tournament: null` and `endedAt` (v1 kept no end time: for a match with an outcome `playedAt` when it was
  entered after the fact, `updatedAt` when it was live; else null) through a cursor in the `versionchange` transaction (`version` and `updatedAt` kept).
  A migration that throws, or a request of the upgrade that fails later (a migration wraps its request callbacks
  with the runner's `guard`), is `STORAGE_UNAVAILABLE { reason: 'migration-failed', version }` with the real error
  as the cause (an abort without an error gets a synthesized `AbortError`; a request error the migration handled
  with `preventDefault` is not a failure); the upgrade is rolled back. A newer database is `STORAGE_VERSION_UNSUPPORTED`; an upgrade blocked by another tab is
  `STORAGE_UNAVAILABLE { reason: 'blocked' }` (a migration that fails after that surfaces on the next open). A
  connection closes itself on `versionchange`; a call on a closed connection is `STORAGE_UNAVAILABLE` with the
  reason it closed: `closed` (`close()`), `version-change` (another connection upgraded) or `closed-by-browser`.

## 3. Server (`apps/server`)

State after Phase 2 (skeleton): `platform/{config,observability,http,database,health,static,realtime}`
exist and work; `modules/*` contain only an empty module and `index.ts` each; `platform/events`,
`platform/backup` and `cli/` are not there yet and arrive with the features that need them. The tree below is
the target layout.

```
apps/server/src/
├─ main.ts                        bootstrap (Fastify adapter, WsAdapter, pino)
├─ app.module.ts                  composition root: module imports only
├─ platform/                      infrastructure with no business logic
│  ├─ config/                     Zod validation of env
│  ├─ database/                   Drizzle client, migrations, UnitOfWork, ids (UUIDv7)
│  ├─ events/                     EventBus (port) + InMemoryEventBus
│  ├─ realtime/                   WS gateway, ChannelRegistry, protocol, heartbeat
│  ├─ http/                       ZodValidationPipe, AppExceptionFilter → error codes
│  ├─ backup/                     daily SQLite backup, rotation
│  ├─ observability/              logger, correlation context, redaction, client error intake, metrics
│  ├─ health/                     /healthz, /readyz
│  └─ static/                     serving the built SPA and display.html
├─ shared/                        framework-free server kernel (no Nest, no Drizzle): AppError; later the AppLogger port
├─ modules/
│  ├─ identity/                   accounts, devices, invites, sessions, challenges, recovery
│  ├─ players/                    players (with or without an account, ADR-0012), offline players
│  ├─ leagues/                    leagues, members and roles, invitations, access policies, tables, display tokens
│  ├─ matches/                    match aggregate, event log, scorer lease, live
│  ├─ rating/                     Elo projection, recomputation, leaderboard
│  ├─ tournaments/                tournaments, registrations, stages, formats, standings
│  ├─ notifications/              per-user inbox: subscribes to other modules' events, stores, pushes via `user:{id}`
│  └─ audit/                      security and correction event log
└─ cli/                           `admin:invite`, `backup:now`, `rating:recompute`
```

- `shared/` is imported by `platform/` and by every module layer except `domain/`; it imports neither of them.
  Modules log through an `AppLogger` port in `src/shared/logging`, implemented by `platform/observability`;
  the port arrives with the first module command (Phase 7, `identity`).
- `createApp` also calls `app.init()`, so anything that must exist before init (adapters, `@fastify/static`,
  hooks, not-found handlers) is installed inside `createApp`, never by the caller. The SPA fallback is an
  `onRequest` hook gated on `request.is404`; `/api` misses fall through to Nest's own not-found handler, so they
  still reach `AppExceptionFilter` as JSON `NOT_FOUND`.
- Fastify's `ignoreTrailingSlash` is global: a controller must not declare both `x` and `x/`.

### 3.1 Module layout (using `matches` as the example)

```
modules/matches/
├─ domain/                        ❗ no Nest, no Drizzle
│  ├─ match.aggregate.ts          invariants, applies events via @edgepong/domain/scoring
│  ├─ scorer-lease.ts
│  ├─ match.events.ts             MatchStarted, MatchFinished, MatchCorrected, MatchDeleted,
│  │                              ResultRecorded, ResultDisputed, SuggestionSent (published)
│  └─ match.repository.ts         port (interface)
├─ application/
│  ├─ commands/
│  │  ├─ create-match.command.ts
│  │  ├─ append-score-events.command.ts
│  │  ├─ record-result.command.ts
│  │  ├─ correct-result.command.ts
│  │  └─ acquire-scorer-lease.command.ts
│  ├─ queries/
│  │  ├─ get-match-state.query.ts
│  │  └─ list-matches.query.ts
│  └─ ports/                      what the module needs from outside (LeagueAccessPort, Clock)
├─ infrastructure/
│  ├─ matches.schema.ts           the module's Drizzle tables (`match_` prefix)
│  ├─ drizzle-match.repository.ts
│  └─ match.mapper.ts
├─ interface/
│  ├─ matches.controller.ts       REST, DTOs from contracts
│  └─ matches.ws-handlers.ts      handlers for `match.*` WS messages
├─ matches.module.ts
└─ index.ts                       public API: MatchesFacade, event types
```

Rule: controllers and WS handlers are thin — parse → call the command → map the response.
Business decisions live only in `domain/` and `application/`.

### 3.2 Module interactions

```mermaid
graph TD
  identity -->|ActorContext| leagues
  leagues -->|LeagueAccessPort / members| matches
  leagues -->|LeagueAccessPort / members| tournaments
  matches -. MatchFinished / MatchCorrected / MatchDeleted .-> rating
  matches -. MatchFinished / MatchCorrected / MatchDeleted .-> tournaments
  tournaments -->|MatchesFacade.createMatch / correctResult / voidMatch| matches
  identity -->|LeaguesFacade.grantMemberships| leagues
  identity -. DeviceRegistered / DeviceRevoked .-> audit
  matches -. MatchCorrected .-> audit
  identity -. DeviceRegistered / RecoveryKeyChanged .-> notifications
  leagues -. InvitationSent / JoinRequested .-> notifications
  matches -. ResultRecorded / ResultDisputed / SuggestionSent .-> notifications
```

`notifications` only consumes events and never calls other modules, so it can grow (Web Push in v1.x)
without touching them.

- Solid arrows are synchronous facade calls (through a port declared by the consuming module).
- Dashed arrows are domain events via `EventBus`; they are published **after the transaction commits**,
  and handlers are idempotent. A failed handler is logged and repaired by a recompute command
  (`rating:recompute`). If ever needed, a transactional outbox can be introduced without changing modules.
- Cycles between modules are forbidden (depcruise). `tournaments → matches` is synchronous,
  `matches → tournaments` is event-only — so there is no cycle.
- **Shared transactions.** A synchronous facade call joins the caller's ambient transaction
  (`platform/database` `UnitOfWork`). Example: registering with an invite that grants league memberships
  creates the user, the device, consumes the invite (identity tables) and calls
  `LeaguesFacade.grantMemberships` (leagues tables) in one SQLite transaction. Each module still writes
  only its own tables; events are still published after commit.
- **Tournaments are a projection.** Only decisions are stored (the tournament, its entries and draw); fixtures,
  standings and the bracket are recomputed on every read from the entries and the linked match results by the
  `TournamentFormat` functions. A match created by a tournament carries its fixture link
  (`tournamentId`, `fixtureId`) and is **managed by the tournament**: `matches` rejects direct
  corrections, deletions and rating changes of it (`MATCH_MANAGED_BY_TOURNAMENT`). A live match started by
  mistake is voided (`tournaments.voidMatch`), which frees its fixture. The organizer corrects a result through
  `tournaments`, which first simulates the change with the format functions; if it changes who qualifies or
  advances while dependent matches have started, the command fails with `CORRECTION_AFFECTS_BRACKET` and the
  fixtures whose matches it would void, and succeeds only when repeated with a confirmation naming exactly those
  fixtures. Then `tournaments` calls `MatchesFacade.correctResult` and `MatchesFacade.voidMatch` (status
  `voided`: kept in history, not rated, its scorer lease is revoked). All calls go `tournaments → matches`, so
  there is no cycle. The local-mode core does the same in one change set (§2.1).

### 3.3 Request authorization

HTTP layout: REST under `/api/*`; `/healthz`, `/readyz`, `/ws` at the root; everything else serves the
SPA (`index.html` fallback) or `display.html`.


`identity` provides `SessionGuard` and `@Actor()` → `ActorContext { userId, deviceId, isAdmin }`.
League permissions are checked by `leagues` via `LeaguePolicy` (`can(actor, 'match.correct', leagueId)`),
exposed to other modules through `LeagueAccessPort`. The scoreboard gets a `DisplayContext` from a display
token (read-only, scoped to the given league/table/tournament).

League visibility is part of the policy: an open league is readable in the catalog by any signed-in
user; a private league is invisible to non-members (requests for it answer `404`, not `403`).

## 4. Data

Each module owns its tables; repositories never JOIN across modules (UI composition goes through
facades/queries). IDs are UUIDv7 (time-sortable, generated by the app).

| Module | Tables |
|---|---|
| identity | `identity_users` (incl. `is_admin`, bound `player_id`), `identity_devices`, `identity_invites`, `identity_sessions`, `identity_challenges`, `identity_recovery_keys`, `identity_instance_settings` (e.g. who may create leagues) |
| players | `players` (display name, color/initials; the account binding is stored by `identity`) |
| leagues | `leagues` (incl. `visibility`, `join_mode`), `league_members`, `league_invitations`, `league_join_requests`, `league_share_links`, `league_tables`, `league_display_tokens` |
| matches | `matches` (status incl. `voided`, `disputed` flag, the fixture link `tournament_id` + `fixture_id`), `match_events`, `match_scorer_leases`, `match_suggestions` |
| rating | `rating_entries` (per match×player: before/after/Δ/K), `rating_standings` (current rating) |
| tournaments | `tournaments` (settings, plan, status `draft` / `drawn` / `cancelled`, the draw), `tournament_entries` (seed, withdrawal) — stages, groups, fixtures and standings are not stored: they are projected (§3.2) |
| notifications | `notifications` (recipient, type, payload IDs, read_at) |
| audit | `audit_events` |

`match_events` is the source of truth for a live match; `matches` stores the denormalized final state
(game scores, winner) for fast queries. A match entered after the fact has no events — only the result.
Correcting a live match appends a `result.corrected` event (the log stays the only truth and the audit
shows what changed); correcting an after-the-fact match updates its result and writes an audit entry.
`identity_invites` carries `max_uses`, `use_count` and the league grants of the invite.
Display tokens are stored in plain form on purpose so organizers can copy a table link again; they grant
read-only access to public scoreboard data and can be revoked.

## 5. Client (`apps/web`) — Feature-Sliced Design

```
apps/web/
├─ index.html                     main app
├─ display.html                   lightweight scoreboard entry (no heavy dependencies)
├─ catalog.html                   component catalog entry (separate build `dist-catalog/`, never in the app)
├─ vite.catalog.config.ts         catalog dev/build (own outDir `dist-catalog/`; the production security headers
│                                 come from `e2e/catalog/serve.mjs`, which serves the build to the catalog tests)
├─ scripts/check-build-output.mjs fails the web build if a catalog chunk lands in `dist/`
├─ android/                       Capacitor
└─ src/
   ├─ app/                        providers (Query, Router, i18n), auth bootstrap, routes, styles
   ├─ pages/                      league-home, league-catalog, leaderboard, match-scorer, match-view,
   │                              tournament, notifications, settings-profile, settings-devices,
   │                              join, recover, admin-invites, admin-users
   ├─ widgets/                    scorer (court, referee sheet or remote column, edit form, expedite counter;
   │                              stays mounted while the summary shows), match-summary (the confirmation
   │                              screen: story, Confirm / Back to scoring, saving, Elo from the rating
   │                              projection, final actions), scoreboard, bracket-view, group-table,
   │                              leaderboard-table, device-list, notification-list
   ├─ features/                   score-match (point, undo, referee, edit: one session holding the decisive
   │                              point; a throw from point/undo/referee goes to the nearest error boundary,
   │                              or is reported once no screen shows that match; confirm rejects and
   │                              applyEdit answers EditThrew with the points stored before it, and their
   │                              caller reports and shows it),
   │                              start-match (settings: format and rated, rules from the domain's
   │                              presets; sides and serve with a fair seeded/crypto toss), record-result (the
   │                              enter-result form judged by the domain's validateResult; useRecordResult gives
   │                              the summary a confirm that records the result with the MT-7 confirmation),
   │                              take-over-scorer, resolve-scorer-conflict, dispute-result,
   │                              invite-to-league, join-league, create-invite, revoke-device,
   │                              export-recovery, import-recovery, seed-tournament
   ├─ entities/                   match (+ SummaryInput: scorer or entered result → summary; projectOutcome folds
   │                              an entered result with the domain; refusal: a core error code → message and
   │                              whether a retry can succeed, for the scorer and the summary), member, league,
   │                              tournament, device, notification: model + api + ui
   ├─ display/                    scoreboard entry: minimal WS client + widgets/scoreboard
   ├─ catalog/                    component catalog (app role, imported by nothing): registry.ts (import.meta.glob of
   │                              stories/<group>/<item>.stories.tsx, one file per item), model/ (catalog build, groups,
   │                              search, routes), shell/ (home map of every group and item; group pages: one section
   │                              per item, `id` = item slug, inline states as tiles, `layout: 'screen'` states as
   │                              cards, an Open menu per state; deep links `?group=<g>#<item>` scroll once async
   │                              content and fonts are ready; on the home map and every group page a left tree:
   │                              groups as disclosures, the current one open; search over titles, keywords and
   │                              story ids: `/` focuses it, Enter opens the first match, Escape clears; a scroll spy
   │                              marks the item in view; below 820 px a Menu disclosure above the content),
   │                              single-story view `?story=<id>`,
   │                              viewport frame, own catalog.css, flows/ (prototype world on the in-memory app core:
   │                              new-match, live-match, enter-result)
   └─ shared/
      ├─ api/                     HTTP client (types from contracts), WS client (reconnect, subscriptions),
      │                           core/: CoreProvider/useCore (app core, ctx, event ids), systemClock, uuidV7Ids, noopLogger
      ├─ crypto/                  keystore (IndexedDB), signer (WebCrypto), recovery-file
      ├─ offline/                 outbox (IndexedDB), sync engine
      ├─ observability/           traceId per action, breadcrumbs, client error reporter (07 §3)
      ├─ servers/                 per-server-origin storage of keys/sessions/outbox (04 §4.0)
      ├─ ui/                      design system: tokens.css (@theme: colour, type, radius; a stable scrollbar gutter,
      │                           painted with the table colour while a full-bleed root has `data-surface="table"`),
      │                           fonts.ts (Fira, self-hosted),
      │                           controls, structure parts and overlays as flat files in ui/ itself (one component
      │                           per file, no subfolders; Sheet, Dialog, Popover on native elements;
      │                           ErrorBoundary: a render that throws shows its error in words with Try again, which
      │                           remounts; every app route mounts one around its screen (Phase 6 routes; in the
      │                           catalog, FlowGate),
      │                           motion/ (MotionProvider, tokens, useReducedMotion, sequence, pause),
      │                           table/ (Court, ServeBall, ScoreDigit, GameChip(s), GameEndOverlay, SavingBall, usePlay)
      ├─ i18n/ · config/ · lib/
```

FSD rules: a layer imports only lower layers (`app → pages → widgets → features → entities → shared`);
slices of the same layer do not import each other; a slice is accessed only through its `index.ts`.
Enforced by ESLint/depcruise.

## 6. Extension points

| Point | Interface | MVP implementations | Future |
|---|---|---|---|
| Scoring rules | `ScoringPreset` in `scoringPresets` (`@edgepong/domain/scoring`) | `ittf-11`, `legacy-21` | custom |
| Rating | `RatingCalculator` | `elo` | `glicko2`, `trueskill`, seasons |
| Tournament format | `TournamentFormat` | `round-robin-groups`, `single-elimination` | `double-elimination`, `swiss` |
| Authenticator | `AuthenticatorVerifier` | `device-key:Ed25519`, `device-key:ES256` | `webauthn` |
| Event bus | `EventBus` | in-memory | Redis |
| Storage | repository ports | Drizzle + SQLite | Drizzle + PostgreSQL |

```ts
// packages/domain/src/tournament/format.ts — format plugin contract
export interface TournamentFormat<Config, State> {
  readonly id: string;
  validateConfig(input: unknown): Result<Config, TournamentError>;
  matchRules(config: Config): MatchRules;              // the stage's match rules (TR-8)
  initialize(stageId: StageId, entries: readonly SeededEntry[], config: Config,
             random: RandomSource): Result<State, InitializeError>; // CONFIG_/ENTRIES_INVALID
  fixtures(state: State): readonly Fixture[];          // all known fixtures, with status
  pendingFixtures(state: State): readonly Fixture[];   // both sides known, no result yet
  applyResult(state: State, result: FixtureResult): Result<State, TournamentError>; // RESULT_INVALID
  standings(state: State): readonly Standing[];
  isComplete(state: State): boolean;
  drawNotes?(state: State): DrawNotes;                 // optional: draw levels relaxed and why
  readonly advancement?: {                             // optional: feeds a later stage
    accepts?(config: Config, count: number): boolean;  // optional plan check of advance.count
    slots(state: State, count: number): readonly Slot[];
    resolve(state: State, slot: Slot): EntryId | null;
  };
}
```

Stages form a pipeline (e.g. groups → knockout). The draw of a later stage is fixed when the stage is
created: it is initialized with placeholder entries before its participants exist. `advancement.slots(state,
count)` yields one `Slot` (opaque id `slot:<stage>:<group>:<position>`, seed, `separationKey` = source
group, structured `source: { stageId, groupId?, position }`) per "group A, 1st place"; `resolve` maps a slot
to the real `EntryId` once that group is complete. A projected fixture side fed by a slot carries that
`source` as `aSlot` / `bSlot` — from the draw on, also once filled — so a bracket or a "next matches" list
can show "1st of group g2" for a side that is still `null` without parsing ids. The knockout draw keeps every
slot on its Reg 3.6.2.3 seeded place, always, and separates the slots of one group like the entries of
one association, as far as possible (Reg 3.6.3.1, 3.6.3.3–4): 1st and 2nd in different halves, 3rd and
4th in the quarters the first two leave, later ones only kept apart in round 1 — each level kept whenever
some draw on the seeded places keeps it and the levels kept before it. A level is relaxed only when an
exhaustive search proves no such draw exists, or when every one of its bounded searches (4 runs of max(256,
16 · n) placements) runs out first — then a draw keeping it may exist. The draw reports both:
`drawNotes: { relaxed: { kind: 'separation' | 'firstRound' | 'byes', level, reason: 'impossible' | 'budget'
}[] }` on `KnockoutState` and on the stage's `StageProjection` (absent for formats without a draw; empty
`relaxed` when every level held), so an organizer can see why two same-group players meet early and a
`budget` relaxation can be logged. Plan
validation asks `advancement.accepts(config, advance.count)` when the format has it: round-robin accepts
only `count === qualifiersPerGroup`, because that value fixes the Reg 3.7.5.5 last-round pairing; any other
count is `PLAN_INVALID { stageId, reason: 'advance-count' }`. Fixture ids start with `<stageId>-` and
results are routed by that prefix, so a stage id that, followed by `-`, starts another stage id (`a` and
`a-g1`) is `PLAN_INVALID { stageId, reason: 'stage-id', conflictsWith }`. Knockout
fixtures become `ready` when the groups feeding both of their sides are complete, so a correction never
redraws the bracket. Final standings are the last stage's, then the non-advancing entries of earlier
stages; groups keep their stage order. A group tie that only a lot can break is drawn per tie: the seed is
derived from the group's `lotSeed` and the tied entry ids, so one tie's outcome does not depend on another. A
row placed by lot while its group still has a fixture without a result is `provisional: true` on its
`Standing` (a later result may change it). The pipeline adds the stage's `stageId` to a format's `initialize` error; `validatePlan` is
exported so a caller can check a draft plan, and `format.matchRules(config)` gives a stage's match rules
without reading its config.
Every stage config carries the stage's `rules: MatchRules` (checked with scoring's `validateRules`; a bad
field is `CONFIG_INVALID { field: 'rules.<field>' }`), so the plan answers "which rules does this match use"
for the scorer (TR-8) and for after-the-fact results (MT-2). `applyResult` checks every outcome with
scoring's `validateOutcome(rules, outcome)` and rejects an invalid one with `RESULT_INVALID { fixtureId,
game, problem }` (a winner contradicting its games, a best-of-1 score in a best-of-5 stage, negative points);
`rules.gamesToWin` and `rules.pointsPerGame` also give the tie-break credits of walkovers and retirements.

`projectTournament(input)` takes one object (plan, entries, seed, results — each a `GivenResult`, a fixture result
with `at`, the epoch ms its match reached the outcome — and the optional `withdrawn: { entryId, at }[]`, `at` in
epoch ms). A withdrawal is not a result: the pipeline derives the walkovers (TR-10)
— every pending fixture of a withdrawn entry without a given result becomes a walkover for the other side,
repeated until none is added, because one walkover can make the next fixture pending. Both sides withdrawn →
the later `at` wins, the same `at` → the better seed in the stage. Derived walkovers are applied like given
results (round-robin tallies them 2 / 0), derived before the first result and after each one (so a knockout
result may follow a group finished by walkovers), never override a given result, and are marked `derived:
true` on the projected fixture (not rated). A fixture listed in the optional `occupied` (a live match, no result
yet) is never derived: it stays pending until the organizer finishes the match (a result, e.g. a retirement) or
voids it, and then the derivation applies.

Event disqualification (TR-12, ITTF Reg 3.5.2.9 / 3.5.2.11) is derived on read too (`pipeline/disqualifications.ts`):
an entry with two given results lost by `disqualified` is out of the event from the `at` of the second (in time
order) and is treated exactly like a withdrawn entry from then on — its remaining fixtures become derived
walkovers, its results stand; with a manual withdrawal as well it is out from the earlier of the two times. The
projection runs in passes, each knowing from the start every disqualification found so far (an entry once found
stays, its time only gets earlier), until a pass adds none, so a fixture where both sides are out is decided by
their real out times whatever the play order; the set only grows, so the passes end (at most entries × results + 1;
more is an invariant error). Then every known entry the last pass did not find is dropped (an earlier pass decided a
both-out fixture before it knew one side's out time, so a later stage got other sides) and the pass runs again, until
it finds every entry it knew (at most entries more passes): the flags and walkovers are those of that pass. The
ordering by real out times above (spec 4b §11.2) is guaranteed for the entries the grow phase settles; an entry first
found in the shrink phase counts as out only from its own result in that pass. Without a
`disqualified` result one pass is enough. Standing rows (`TournamentStanding`, stage and final) carry `disqualified: true` for such an entry:
its place is forfeited, ranks are computed as without it and nobody moves up. Correcting or voiding one of the two
disqualifications re-projects without them. A correction never re-times its result: the app core's `at` is the
match's `endedAt`, which a correction keeps, so correcting only the score of a disqualification leaves the entry's out
time where it was; a result entered late counts from when it was played (`playedAt`), not from when it was entered.
A withdrawal alone never sets the flag.

A result correction in an earlier stage is checked with `simulateCorrection(input)`: it takes one object
(plan, entries, seed, results, `withdrawn`, `occupied`, the corrected `GivenResult` — `at` the time of the
correction — and the `started` fixture ids) and returns `{ projection, voided, ignoredStarted }` — the projection after the correction, the sorted
ids of the fixtures to void (positional ids, so they stay comparable) and the sorted `started` ids that are no
fixture of the tournament (stale caller data: returned for the caller to log, never silently dropped). A fixture whose
only result is a derived walkover is never voided — there is no match to void; the re-projection derives it
again for its new sides. Nothing is written until the caller confirms. See
`docs/specs/2026-11-29-domain-design.md` §4.5.

The domain package exposes four entry points: `@edgepong/domain` (shared kernel: `Result`, errors, ids,
random, registry), `@edgepong/domain/scoring`, `@edgepong/domain/rating` and `@edgepong/domain/tournament`.

A new format = a new folder in `packages/domain/src/tournament/formats/` + registration in the registry.
The tournaments module core does not change.

## 7. Deployment

TLS is terminated by the operator's reverse proxy; the app speaks plain HTTP/WS
([ADR-0010](adr/0010-tls-at-operator-proxy.md)).

```mermaid
graph LR
  user[Browser / APK / TV] -- HTTPS + WSS --> proxy[Operator's proxy :443<br/>nginx / Traefik / Caddy profile]
  proxy -- HTTP/WS --> app[edgepong :3000<br/>NestJS + SPA]
  app --- vol[(/data<br/>edgepong.db<br/>backups/)]
```

```yaml
# infra/compose.yml (sketch)
services:
  app:
    image: ghcr.io/pavelrazuvalau/edgepong:main  # until v0.1; from v0.1 on pin the major tag (:0)
    environment:
      PUBLIC_ORIGIN: https://edgepong.example.com   # required; the only source of the public origin
      # Whose X-Forwarded-For is trusted. A host proxy via the published 127.0.0.1:3000 appears as the Docker
      # bridge gateway (172.17.0.1, 172.18+.0.1), not 127.0.0.1. 172.16.0.0/12 covers it but trusts any
      # container on those bridges; the exact gateway IP is tighter. Never 127.0.0.1 alone.
      TRUST_PROXY: 172.16.0.0/12
    ports: ["127.0.0.1:3000:3000"]               # reachable only by the local proxy
    volumes: ["./data:/data"]
    restart: unless-stopped
    logging: { driver: json-file, options: { max-size: 10m, max-file: "5" } }
```

- **Own proxy (e.g. nginx + Let's Encrypt):** proxy `https://edgepong.example.com` to `127.0.0.1:3000`
  with WebSocket upgrade headers — `infra/nginx.conf.example`.
- **No proxy yet:** `docker compose -f compose.yml -f compose.caddy.yml up -d` adds **Caddy**, which
  obtains and renews Let's Encrypt certificates, redirects HTTP → HTTPS and proxies WebSockets; its
  whole config is `edgepong.example.com { reverse_proxy app:3000 }`.
- The app itself sends CSP, HSTS (when `PUBLIC_ORIGIN` is HTTPS) and other security headers, and never
  derives its origin from `Host` / `X-Forwarded-*`.
- **Development:** `http://localhost` needs no certificate. Phones and the APK on the LAN use a
  `mkcert` certificate (local CA installed once on the device). e2e runs behind Caddy `tls internal`.

Upgrade: `docker compose pull && docker compose up -d` — migrations run on startup, preceded by an
automatic database backup.

## 8. Observability

Logging, correlation, redaction, client error reporting and diagnostics: [07-observability.md](07-observability.md).
