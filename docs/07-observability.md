# 07. Observability

Goal (PRD OP-6…OP-9): someone who has **only the logs** — a self-hoster, or a maintainer reading a bug
report — can tell what failed, where, and why, without access to the running code or the server.

## 1. Log format

One JSON object per line on stdout (`nestjs-pino`); Docker handles rotation
(`json-file`, `max-size: 10m`, `max-file: 5` in `compose.yml`). Every line carries:

| Field | Example | Purpose |
|---|---|---|
| `time`, `level` | `2026-11-28T12:00:00.123Z`, `info` | |
| `app.version`, `app.commit` | `0.2.0`, `d8f0cba` | which build produced the line |
| `event` | `server.started` | stable machine key for search and alerts; one of `LOG_EVENTS` (`platform/observability/log-events.ts`) |
| `module`, `op` | `matches`, `append-score-events` | where: module and use case (command/query name) |
| `msg` | `score event rejected` | short, stable, human-readable |
| `reqId` | `r_<uuid>` | one HTTP request or one WS message |
| `connId` | `c_<uuid>` | one WS connection (spans many messages) |
| `clientId` | `d_7f3a…` | pseudonymous device ID (the device UUID, never a name) |
| `traceId` | `t_<uuid>` | the client action that started it all (sent by the client, see §3) |
| domain IDs | `leagueId`, `matchId`, `tournamentId`, `seq`, `epoch` | the business object involved |
| `durationMs` | `12` | on completion lines |
| `errorCode` | `VALIDATION_FAILED` | catalog code (the one the client receives) on every line about a request or WS message whose client receives an error. Operational warn/error lines carry none (see §2). Not named `code`: a top-level `code` is redacted (§4) |
| `status` | `400` | HTTP status of a rejected or failed request line |
| `err.code`, `err.message`, `err.cause`, `err.stack` | `LEASE_REVOKED`, … | errors only (§2) |

ID format: a type prefix + a UUID (the server generates UUIDv7; the client may send any UUID version).

If logs are shipped to Elasticsearch with the ECS mapping, rename `event` to `event.action` at ingestion (ECS defines `event` as an object).

Correlation IDs are kept in an async context (`AsyncLocalStorage`), so code never passes them by hand
and every line inside a request/WS message gets them automatically.

## 2. What is logged, at which level

| Level | When | Examples |
|---|---|---|
| `error` | the system failed to do what it should; needs attention | unhandled exception, DB error, backup failed, migration failed |
| `warn` | a rejected or suspicious action, or degraded state | `SEQ_GAP`, `LEASE_REVOKED`, invite brute-force rate limit hit, disk < 10%, WS heartbeat lost |
| `info` | lifecycle and business state changes | startup (version, config summary), migration applied, match started/finished/corrected, device registered/revoked, tournament stage advanced, backup done |
| `debug` | detail for troubleshooting, off by default (`LOG_LEVEL=debug`) | every WS message type, every HTTP request, fold results |

HTTP failures (`platform/http` exception filter): a 4xx is `request.rejected` at `warn` with `errorCode`, `status` and,
for schema failures, `issues` (`[{ path, issue }]`: field paths and Zod issue codes, never submitted values); it has no
`err`. A 5xx (including 5xx `HttpException`s) is `request.failed` at `error` with `errorCode: INTERNAL_ERROR`, `status`
and `err` carrying the original error as its `cause` chain; `err.code` repeats `INTERNAL_ERROR` there and is kept.
The client only ever gets the catalog code and a fixed message.

A WS message handler that throws is `ws.handler.failed` at `error` with `errorCode: INTERNAL_ERROR` and `err`; the
socket is closed with 1011 and other connections are unaffected.

Rules:

- Every info/warn/error line has an `event` from the catalog; `msg` is free text and may change.
  Keys are lowercase dotted, two or more segments (`^[a-z]+(\.[a-z][a-z_]*)+$`): the first (area) segment has no underscore, later ones may (`datadir.not_writable`, `ws.message.rejected`).
  Framework lines (Nest `InstanceLoader`, `RoutesResolver`, `RouterExplorer`, `NestFactory`, `NestApplication`) are `debug`;
  other framework lines (those with a Nest `context`) without an explicit event get a fallback from `FALLBACK_EVENTS`
  (`app.info`/`app.warning`/`app.error`, `request.failed` for errors inside a request). Lines written by our own code
  never use fallbacks: no `context` means an explicit `LOG_EVENTS` value (enforced by a test).
- A warn/error line about a request or WS message whose client receives an error has an **`errorCode` from the
  catalog** (`packages/contracts/errors`) — the same code the client receives. Operational warn/error lines
  (`request.slow`, `readiness.failed`, `static.disabled`, `ws.upgrade.rejected`, `datadir.not_writable`,
  `migration.failed`) are identified by their `event` alone, plus `err` (with its **cause chain**,
  `err.cause`) when there is an exception, so a log line maps to one known situation.
- A **domain rejection** (e.g. invalid event) is `warn` with the reason and the IDs needed to replay it
  (`matchId`, `seq`, event type) — enough to reproduce with the fold and the test vectors.
- **Startup** logs version, commit, Node version, enabled features and a redacted config summary.
- One line per **completed** request/WS message at `debug` (method/type, status/result, `durationMs`);
  slow ones (> 500 ms) at `warn`. HTTP completion lines carry `method`, the matched `route` template
  (never the raw path or query string: paths can contain share tokens), `status` and `durationMs`.
- `X-Trace-Id` is logged (as `traceId`) only if it validates as a `TraceId`; invalid values are dropped, never logged.

### Log events from the application core

The core logs through the injected `CoreLogger` port (never `console`); a failing logger never changes a result.
Business lines are written after the commit, so a line never claims a change that did not commit; a command's
line is `info`, or `warn` when the committed change carries something to look at (`BusinessLog.level`). No user text
(names, correction reasons, error messages) and no score data goes into fields: only ids, `useCase`, `durationMs`,
`errorCode` and other non-free-text values — codes, kinds and flags such as `status`, `rated`, `appended`,
`outcomeKind`, `matches`, `full`, `conflicts`, `issues` (paths and Zod codes) and, on `usecase.failed`, `kind`,
`reason` (a closed set, `StorageFailureReason`), `version`, `supported`, `fixtureId`, `stageId`, `errorName`,
`causeName`.

| `event` | Level | When |
|---|---|---|
| `usecase.completed` | `debug` | a command or query succeeded (`useCase`, `durationMs`) |
| `usecase.rejected` | `warn` | an expected failure was returned (`errorCode` plus the scalar fields of the error details: ids, codes, indexes; lists as `a:b,a:b`) |
| `usecase.failed` | `error` | a throw: a `StorageError` with its `STORAGE_*` code plus its `kind`, `id`, `reason`, `version`, `supported`, `fixtureId`, `stageId` details (a tournament that does not project: the domain code as `reason`, the fixture or stage it names, and the domain refusal as cause, so `causeName` is the code); anything else `INTERNAL_ERROR` plus `errorName` (the error's `name`, never its message); either adds `causeName` (the `name` of an `Error` cause, never its message); the error is rethrown unchanged |
| `match.started` / `match.finished` / `match.corrected` / `match.deleted` | `info` | the match changed state and the change committed (a tournament fixture's start or result adds `tournamentId`, `fixtureId`) |
| `league.created` | `info` | a league was created |
| `tournament.created` / `tournament.drawn` / `tournament.draw_undone` / `tournament.cancelled` | `info` | the tournament changed state and the change committed (`tournamentId`, `leagueId`; `drawn` adds the entry count) |
| `tournament.withdrawal` | `info` | an entry was withdrawn (`tournamentId`, `playerId`) |
| `tournament.corrected` | `info` | a fixture result was corrected (`tournamentId`, `fixtureId`, `matchId`, `voidedCount`: later fixtures whose matches were voided) |
| `tournament.correction.ignored_started` | `warn` | a committed correction found started fixtures the draw does not know (`tournamentId`, `count`); they were not voided — stale or mismatched data to look at |
| `match.voided` | `info` | a tournament match was voided: a live one by `voidMatch` or `cancel`, or any started one by a confirmed correction (`matchId`, `tournamentId`) |
| `data.exported` / `data.imported` | `info` | a data export or import completed; counts per kind only (one field per exported kind: `player`, `localProfile`, `league`, `membership`, `match`, `matchEvent`, `tournament`, `tournamentEntry`), never names or file contents; written by the use case itself, not from a change set |
| `data.import.refresh_failed` | `warn` | after an import wrote, a league's full rating refresh failed (`leagueId`, `errorCode`: the refresh's error value, its `StorageError` code, or `INTERNAL_ERROR`); the import stands and the projection stays stale (queries recompute, `fresh: false`) until the next refresh |
| `data.import.history_unreadable` | `warn` | an import found a device history row (`leagueHistory`, `tournamentHistory`) for an id of the file that fails its schema; its watermark restarts at the clock instead of the stored version + 1, and the import goes on (`kind`, `id`) |
| `rating.refreshed` | `info` | a league's rating projection was rewritten |
| `rating.refresh.conflict` | `warn` | a refresh after a command lost a race (`CONCURRENT_MODIFICATION`, `leagueId`); not retried, the projection may stay stale (queries recompute, `fresh: false`) until the next refresh |
| `rating.refresh.failed` | `error` | a refresh after a command returned any other error value (`leagueId`, `errorCode`): a bug; the committed result is still returned and the projection stays stale |

### Error codes from the application core

Added by the shared app core (`packages/app-core`, Phase 4a). Expected failures are returned as `Result` values;
infrastructure failures are thrown as `StorageError` with the original error as `cause`.

| Code | When | Kind |
|---|---|---|
| `VALIDATION_FAILED` | the input fails its contracts schema (`issues`: path and Zod code, never the value), or a use case's own input check (e.g. `matches.appendEvents`: an `eventId` stored for another match, `duplicate`, or resent with another event, `conflicting-resend`) | returned |
| `PLAYER_NOT_FOUND` | a referenced player does not exist | returned |
| `LEAGUE_NOT_FOUND` | a referenced league does not exist | returned |
| `MATCH_NOT_FOUND` | a referenced match does not exist | returned |
| `NOT_A_MEMBER` | the player is not an active member of the league | returned |
| `ALREADY_A_MEMBER` | the player is already an active member of the league | returned |
| `SAME_PLAYER` | both sides of a match are the same player | returned |
| `MATCH_NOT_LIVE` | a live-scoring command targets a match that is not live (ended or voided) | returned |
| `MATCH_NOT_FINISHED` | a command needs a finished or abandoned match (a correction of a live or voided one; `tournaments.correctResult` on a fixture whose latest match has no result) | returned |
| `MATCH_DELETED` | the match was deleted: "gone", not "never existed" (`MATCH_NOT_FOUND`); also from `matches.get` and `matches.appendEvents` | returned |
| `RESULT_INVALID` | a recorded outcome violates the rules of the match | returned |
| `RULES_INVALID` | match rules fail validation | returned |
| `RATING_PARAMS_INVALID` | rating parameters fail validation | returned |
| `EVENT_REJECTED` | the domain fold rejected a submitted score event; the domain code is in `details.reason`, its index in the batch in `atIndex`. A stored log that does not fold — also when a correction appends `result.corrected` to it — is `STORAGE_CORRUPTED` (`kind: matchEvent`, the domain code as `reason`) | returned |
| `CONFIRMATION_REQUIRED` | a result needs the MT-7 confirmation; in 4a the acting player confirms it in the input (`confirmation: { confirmed: true }`); `data.import` without `confirmed: true` (left out or `false`) | returned |
| `PROFILE_EXISTS` | the local profile is already set | returned |
| `CONCURRENT_MODIFICATION` | a record changed since it was read (two tabs or requests); never retried by the core | returned |
| `TOURNAMENT_NOT_FOUND` | a referenced tournament does not exist | returned |
| `TOURNAMENT_NOT_DRAFT` | the command needs a draft tournament (entries, plan, draw, delete) | returned |
| `TOURNAMENT_NOT_DRAWN` | the command needs a drawn tournament (start, record, void or correct a fixture's match, withdraw, undo draw, cancel) and it is a draft or cancelled (`details.status`): a cancelled tournament is read-only, a correction included | returned |
| `TOURNAMENT_HAS_MATCHES` | the draw cannot be undone: a fixture already has a match | returned |
| `ALREADY_ENTERED` | the player is already entered in the tournament | returned |
| `NOT_ENTERED` | the player is not entered in the tournament | returned |
| `ALREADY_WITHDRAWN` | the entry is already withdrawn | returned |
| `PLAN_INVALID` | a tournament plan fails the domain's validation: `reason` (`empty` alone, for a plan without stages; else `duplicate-stage`, `stage-id` with `conflictsWith`, `unknown-format`, `config` with the first invalid `field` when known, `advance-missing`, `advance-not-supported`, `advance-on-last`, `advance-invalid`, `advance-count`) and the `stageId` | returned |
| `ENTRIES_INVALID` | the entries cannot be drawn; `details.reason`: `too-few` for the plan (`entries`, round-robin `groupCount`), `duplicate-entry`, `duplicate-seed` (`seed`), or a manual order that lists an entry twice (`order-repeats`), names one not entered (`order-not-entered`) or leaves one out (`order-missing`), each with that `entryId`; `stageId` when a stage raised it | returned |
| `FIXTURE_NOT_READY` | the fixture cannot take this action; `details.reason` with its `fixtureId` and projected `status`: `unknown-fixture` (no such fixture, `status: 'unknown'`); `not-pending` (start or record on a fixture that is waiting, a bye or done); `side-out` (pending, but a side is out of the event — withdrawn or event-disqualified (TR-12) while a live match holds it — `status: 'ready'` and that side's `playerId`, checked before `FIXTURE_HAS_MATCH`); `no-match` (`tournaments.voidMatch` or `tournaments.correctResult` on a fixture without a kept match) | returned |
| `FIXTURE_HAS_MATCH` | the fixture already has a live or finished match | returned |
| `MATCH_MANAGED_BY_TOURNAMENT` | `correctResult`, `delete` or `setRated` on a match linked to a tournament fixture | returned |
| `CORRECTION_AFFECTS_BRACKET` | a correction would void the matches of later fixtures (started or with results); `details.voided` lists `{ fixtureId, matchId }` by fixture id, and `confirmVoided` must name exactly those fixtures (else the error again with the current list) | returned |
| `IMPORT_INVALID` | the import file fails validation (nothing is written): `step` (`envelope`, `schema`, `unique`, `reference`, `derived`), the record's `kind` and `id` (left out when not well-formed) and `path` into the file (`records.<kind>.<index>[.<field>]`), never a value; step `derived` adds `reason`: `log-gap`, `fold-mismatch`, `log-not-started` or the domain's scoring code (a log that does not fold), `seed-invalid`, the domain's tournament code or `invalid-record` (a tournament that does not project), `fixture-unknown`, `fixture-occupied`, `wrong-sides` | returned |
| `IMPORT_VERSION_UNSUPPORTED` | the import file's `formatVersion` is newer than this code understands (`formatVersion`, `supported`) | returned |
| `STORAGE_UNAVAILABLE` | the storage backend cannot be opened or used | thrown (`StorageError`) |
| `STORAGE_VERSION_UNSUPPORTED` | stored data is from a newer or unknown schema version | thrown (`StorageError`) |
| `STORAGE_CORRUPTED` | stored data fails its schema or invariants, or a level-0 record names a missing one (`reason: dangling-reference`), or the database lacks a store or index the code expects (`reason: schema-mismatch`), or a record given to `Store.replaceAll` fails its schema (`invalid-record`) or takes an id or unique key another holds (`duplicate-key`); nothing is written | thrown (`StorageError`) |

## 3. Client errors (OP-7)

- Web and APK generate a `traceId` per user action and send it as the `X-Trace-Id` header / WS envelope field.
- Uncaught errors, failed requests and offline-queue conflicts are buffered on the device and sent to
  `POST /api/client-errors` (rate-limited, max 50 per device per hour, size-limited) with: `traceId`, app version,
  platform (web/android, browser/WebView version), route, error code/message/stack, and the last
  10 breadcrumbs (route changes, WS state, outbox size).
- The server logs them at `warn` with `source: client`, so a user's report ("the score didn't show") can be
  followed from the phone to the server by `traceId`.

## 4. Redaction — never in logs

Invite codes, session tokens, display tokens, share-link tokens, nonces, signatures, public or private
keys, recovery files, passphrases, raw request bodies of `/api/auth/*`, IP addresses beyond the rate-limit
key (stored hashed). Display names are not logged — use IDs.

What the logger guarantees (`redaction.ts`, a pino `formatters.log` hook; tests in `redaction.spec.ts`):

- **Key-based redaction at any depth.** The value of any secret key (the list above, plus `authorization`, `cookie`,
  `set-cookie`; case-insensitive) is replaced with `[Redacted]` anywhere in the log object: nested objects, arrays,
  and `err`/`cause` chains. Exception: `code` as an own property of a real `Error` instance (`err.code`) is the error code and is kept;
  in plain objects, even under `err`/`cause`, it is redacted.
- **Depth cap 10.** Anything nested deeper is replaced with `[Truncated]`.
- **URL queries stripped.** Any string field named `url` or `path` loses its query string and fragment.
- **Never serialized:** request headers and bodies (only `method` is logged for a request).

What it does NOT do: **no value scrubbing of free text.** A secret interpolated into `msg`, `err.message`, a cause
message or a stack trace is logged as is. Rule: error messages and `msg` never interpolate secret values; pass IDs as
fields, never secrets. A unit test pins this limit so nobody assumes otherwise.

## 5. Health, metrics, diagnostics

- `/healthz` — process is alive. `/readyz` — DB writable, migrations at the expected version, disk space
  above threshold. The last-backup-younger-than-26 h check arrives with OP-3 (Phase 11). `readiness.failed`
  (`warn`) is logged once when `/readyz` turns not-ready, `readiness.recovered` (`info`) when it is ready
  again; repeated probes while the state is unchanged log nothing.
- `/metrics` (OP-9, off by default, `METRICS_ENABLED=true`) — Prometheus format: requests and errors by
  code, WS connections, outbox lag, backup age.
- `edgepong diag` (OP-8) — writes a redacted bundle: version/commit, config without secrets, migration
  state, table row counts, `/readyz` result, the last 500 `warn`/`error` log lines. Safe to attach to a
  public bug report.

## 6. Audit log vs. technical logs

`audit_events` (DB, `audit` module) answers *who did what* (device revoked, result corrected) and is shown
in the app. Technical logs (stdout) answer *what went wrong and where*. Security-relevant events go to both;
the technical log line carries the IDs only.
