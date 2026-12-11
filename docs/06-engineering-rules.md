# 06. Engineering rules

These rules apply to humans and to AI generation alike. **Boundaries (§2) and types (§3) are hard
rules — violations break CI. Size limits (§1) are signals — they warn, they never fail the build.**

## 1. Size and shape of code (signals)

Small, single-purpose files keep code reviewable and cheap for AI to read and edit correctly. But a
size number is a proxy, not the goal: chasing it produces mechanical splits that are worse than one
cohesive file. So size limits are **warnings**.

| Signal | Warns above | Check |
|---|---|---|
| Lines per file (excluding blanks and comments) | 300 | ESLint `max-lines` (`warn`) |
| Lines per function | 60 | ESLint `max-lines-per-function` (`warn`) |
| Cyclomatic complexity | 12 | ESLint `complexity` (`warn`) |
| Function parameters | 4 (otherwise an object) | ESLint `max-params` (`warn`) |
| React component | one per file; > 150 lines | review |

Not checked at all: tests, generated migrations, JSON test vectors, i18n dictionaries, docs.

**How to act on a warning:**

- When a change **creates or grows** a file past a warning, decide in the same change: split it
  **by responsibility** (a second reason to change lives in the file), or keep it and say why in the
  commit/PR description (e.g. "one state machine, splitting would scatter it").
- Never split mechanically (`part1.ts`, `helpers2.ts`) just to silence the warning.
- Warnings already present in a file you only touch in passing are not your task.
- Reviews (human or `requesting-code-review`) look at new warnings in the diff and challenge them.

**Hard shape rule:** one command or query per file (use cases never accumulate in a "service").

## 2. Dependency boundaries (dependency-cruiser)

Server:

Rules live in `.dependency-cruiser.cjs` (rule name in parentheses); each has a fixture in
`tools/arch-tests/fixtures/depcruise/` (`violations/` must fail, `clean/` must pass), checked by `pnpm test`.

- `modules/*/domain/**` → only `@edgepong/domain` and the same `domain/`. **No** `@nestjs/*`, `drizzle-orm` (`domain-pure`).
- `modules/*/application/**` → own `domain/`, own `ports/`, `apps/server/src/shared/**`, `@edgepong/domain`, `@edgepong/contracts` (types); nothing else (`application-no-framework`).
- `modules/*/infrastructure/**` → own `application/`, `domain/`, `ports/`, `platform/database`, `shared/**`, `drizzle-orm`, `@nestjs/*`,
  and **other modules' `index.ts`** (R8; e.g. an access-port adapter calling a facade) (`infrastructure-allowed`).
- `modules/*/interface/**` → own `application/`, `shared/**`, `@edgepong/contracts`, `@nestjs/*`, `nestjs-zod` (`interface-allowed`).
- `modules/A/**` → `modules/B/**` **only** through `modules/B/index.ts` (`module-only-via-index`).
- No cycles (`no-circular`).
- `platform/**` does not import `modules/**` (`platform-not-modules`).
- `apps/server/src/shared/**` (`AppError`, later the `AppLogger` port in `shared/logging`, implemented by
  `platform/observability` and introduced with the first module command in Phase 7, `identity`) imports no `@nestjs/*`,
  `drizzle-orm`, `platform/**` or `modules/**` (`server-shared-pure`).

Packages:

- `packages/domain` — **no** dependencies (no runtime deps, no Node APIs, no DOM) (`pkg-domain-no-deps`, `pkg-no-node-builtins`).
- `packages/contracts` → `zod` only (`pkg-contracts-zod-only`).
- `packages/auth-protocol` → `contracts`; no Node- or DOM-specific APIs (encodings implemented by hand) (`pkg-auth-protocol-contracts-only`).
- `packages/app-core` → `domain`, `contracts`, `zod` (`pkg-app-core-deps`); only `src/testing/**` may import `vitest`
  (`app-core-vitest-only-in-testing`), and production code never imports `src/testing/**` — test wiring lives
  there and only test files use it (`app-core-testing-only-in-tests`). No Node built-ins. Outside spec and bench
  files (`*.spec.ts`, `*.bench.ts`) ESLint forbids a fixed list of host globals — `window`, `document`,
  `indexedDB`, `navigator`, `localStorage`, `sessionStorage`, `crypto`, `Date`, `performance`, `setTimeout`,
  `setInterval`, `clearTimeout`, `clearInterval`, `queueMicrotask` — and `Math.random` (`no-restricted-globals` /
  `no-restricted-properties`); globals off that list (e.g. `fetch`, `location`, `console`) are not caught by the
  rule but are just as off-limits: time, ids and storage come through ports.
- `packages/storage-indexeddb` → `app-core`, `contracts`, `zod`; no Node built-ins (`pkg-storage-indexeddb-deps`).
  Outside spec and bench files the same list applies minus `indexedDB` (its default backend) plus `setImmediate`;
  the IndexedDB API types it works with (`IDBKeyRange`, `DOMException`, …) are allowed.
- `pkg-no-node-builtins` covers `domain`, `contracts`, `auth-protocol`, `app-core`, `storage-indexeddb`. Package rules
  exempt test code (`*.spec.ts`, `*.bench.ts`).

Client (FSD): `app → pages → widgets → features → entities → shared` (`fsd-layer-order`); a slice is imported only
through its `index.ts` (`fsd-slice-via-index`); slices of the same layer do not import each other (`fsd-no-same-layer-slices`).
`display/` (the read-only scoreboard entry, `display.html`) is a top-level entry beside `app`: it may import only
`widgets`, `entities` and `shared`, and no layer imports it. Its bundle must not contain React (checked by the web build).
`catalog/` (the component catalog, `catalog.html`, a separate build) plays the `app` role: it may import any layer
(slices through their `index.ts`), and nothing else in `apps/web/src` imports it (`catalog-isolated`); the production
build must contain no catalog file (checked by the web build). The catalog has its own stylesheet (`catalog/catalog.css`)
and `app/styles.css` excludes `src/catalog` from Tailwind's scan (`@source not`), so catalog-only utilities never reach the app CSS.
Colours come only from the tokens in `shared/ui/tokens.css`: no raw hex in `shared/ui/**/*.tsx` (`tokens.spec.ts`).
Only `catalog/`, spec files (`*.spec.ts(x)`) and the spec helpers in `src/test-utils/` may import
`@edgepong/app-core/in-memory` (`in-memory-only-catalog`): the app never runs on the in-memory store.
The import resolves into `packages/app-core/dist/`, so depcruise keeps workspace build output as a dependency target
(`doNotFollow`, not `exclude`).
`src/test-utils/` itself is imported only by spec files, `src/test-setup.ts` and `test-utils/` (`test-utils-only-specs`).

## 3. TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`.
- `any` is forbidden (`@typescript-eslint/no-explicit-any: error`); at boundaries use `unknown` + Zod.
- Domain errors use `Result<T, E>` (`packages/domain/src/shared/result.ts`), no exceptions.
  The application layer turns a domain error into an `AppError` with a code from `contracts/errors`.
- Branded IDs (`type MatchId = Brand<string, 'MatchId'>`).
- Error messages and log `msg` never interpolate secret values: pass IDs as fields, never secrets (`07` §4).
- Time only through a `Clock` port (testability); randomness through a `RandomSource` port.

## 4. Naming

| What | Pattern |
|---|---|
| Command | `verb-noun.command.ts` → `class CreateMatchCommand` / handler `CreateMatchHandler` |
| Query | `get-…/list-….query.ts` |
| Port | `*.port.ts` or `*.repository.ts` (interface) |
| Adapter | `drizzle-*.repository.ts`, `in-memory-*.repository.ts` (tests) |
| Tables | module prefix: `match_events`, `identity_devices` |
| WS types | lowercase `domain.action`: `match.events.append` |
| Error codes | `UPPER_SNAKE` in `contracts/errors`: `INVITE_EXPIRED`, `LEASE_REVOKED` |

**Repository language: English.** Everything committed is written in English: code, identifiers, comments, docs, ADRs,
specs, plans, commit messages, design mock-ups and their captions, story labels. Only two kinds of non-English text are
allowed: translations in i18n locale files (PL-3) and deliberate test data that proves rendering of other scripts
(e.g. Cyrillic player names, font samples), kept to the stories and tests that need it. Discussion with the owner may
be in any language; what lands in the repo is translated first.

## 5. Testing

| Level | Where | Tool | Requirement |
|---|---|---|---|
| Domain | `packages/domain` | Vitest + JSON test vectors | ≥ 90% coverage, all scoring rules and formats |
| App core | `packages/app-core` | Vitest + the in-memory store (`@edgepong/app-core/testing`), `FakeClock`, `SequentialIds` | ≥ 90% coverage of the production code plus the in-memory store and the test doubles the testing entry ships (fixtures, journeys, oracles and contract suites under `src/testing/` are tests, not measured); every use case: happy path + each failure code |
| Store contract | `packages/app-core` (in-memory), `packages/storage-indexeddb` (`fake-indexeddb`) | `describeStoreContract`, `describeJourneys`, `describeInvariants` | both stores pass the same suites; `storage-indexeddb` ≥ 90% coverage, plus its migrations and error mapping |
| Application | `modules/*/application` | Vitest + in-memory repositories | every command: happy path + failures |
| Infrastructure | repositories | Vitest + real SQLite in a temp file | |
| API / WS | `apps/server/test` | Fastify inject + `ws` client | contracts checked against Zod schemas |
| Client | `apps/web` | Vitest + Testing Library | features and widgets |
| Catalog | `apps/web/src/catalog` (dev-only entry, not in the production build) | Playwright against the built catalog (`pnpm --filter @edgepong/e2e run test:catalog`); snapshots only in the pinned container (`e2e/scripts/catalog-in-container.sh`) | every `shared/ui` component has stories for its states and content extremes (spec §4.5); add a story: a file `src/catalog/stories/<group>/<item>.stories.tsx` exporting `item` (states that open an overlay, lock scroll or follow the real viewport are `layout: 'screen'`; a `shared/ui` component shown only inside another component's states goes into `keywords`, so search finds it by name), then baseline its snapshots with `e2e/scripts/catalog-in-container.sh --update-snapshots` and run the script again without the flag: `ids.spec` must pass (in the baseline run it may check before the sweep has written the files); sweep: visual snapshot, axe, no overflow, CSP; navigation: home map and every group page at phone and desktop pass axe, CSP and no overflow, with nothing open |
| E2E | `e2e/` | Playwright | the key journeys J1–J8 (PRD §1.3) over HTTPS (Caddy `tls internal`); security headers (CSP, HSTS) are asserted |
| Security | `platform/observability` | Vitest | known secrets fed through the logger never appear in output (07 §4) |

New behavior is written test-first (red → green → refactor).

**Every task proves its failures, deterministically:**

- **Red first, for the right reason.** A new test is run and seen failing *before* the code exists, and
  the failure message matches the missing behavior (not a typo, import or setup error).
- **Failure paths are tests too.** Each command/endpoint covers its rejections explicitly (invalid input,
  forbidden, conflict, each error code it can return) — not only the happy path.
- **Deterministic.** Time only via `Clock` / fake timers, randomness via `RandomSource` or a fixed seed,
  IDs injected; no real network, no `sleep`; each test gets its own temp-file DB. Tests do not depend on
  order: CI runs Vitest with `--sequence.shuffle` and prints the seed, so a failure is reproducible.
- **Motion review.** Every UI feature states where motion helps, which kind, and how it degrades under reduced motion
  (reduced motion shows the final frame). Motion comes from `shared/ui/motion` (tokens, `createSequence`, `RandomSource`);
  ESLint forbids `AnimatePresence mode="popLayout"` (it injects a `<style>`, blocked by the CSP) and any `motion` import
  under `src/display/`.
- **Flaky = broken.** No retries that hide failures (Playwright `retries: 0` in CI); a flaky test is
  fixed or deleted with the reason in the commit.

## 6. CI (GitHub Actions)

Job `check` (every push and PR):

1. `pnpm install --frozen-lockfile`, then `pnpm peers check` (no unmet or conflicting peer dependencies)
2. `pnpm format:check`
3. `turbo run lint typecheck` (ESLint, `tsc --noEmit`)
4. `pnpm test:ci` — Vitest with `--sequence.shuffle`, seed = the run id (printed in the log, reproducible with `VITEST_SEED`). On GitHub Actions Vitest adds its `github-actions` reporter: failures become PR annotations and each package writes a results table to the job summary (`turbo.json` passes `GITHUB_*` through to `test`; titles set in `packages/config/vitest.base.ts`)
5. `pnpm depcruise` — architecture boundary check
6. `turbo run build`

Pipeline: `check` -> `build` -> `e2e` -> `publish`, and `check` -> `catalog` beside it. The image is built exactly once.
- `catalog` (after `check`, all events): runs in the pinned `mcr.microsoft.com/playwright:v1.65.2-noble` container (Node
  from `.nvmrc`), builds `@edgepong/web` and its dependencies, then the catalog (`catalog:build` → `dist-catalog/`), and
  runs `pnpm --filter @edgepong/e2e run test:catalog`: every story at every viewport preset gets a visual snapshot, axe
  (WCAG 2.2 AA) and the no-overflow check, served by `e2e/catalog/serve.mjs` with the production security headers; a
  CSP violation on any story fails, and so does any uncaught page error, console error or failed request a story raises,
  also after it rendered (the error-boundary stories expect React's log of the error they show, and only that).
  Snapshots are compared only in that container (`CATALOG_IN_CONTAINER`); locally
  `e2e/scripts/catalog-in-container.sh [--update-snapshots]` runs the same image. Outside it the suite skips only the
  pixel comparison. The report is uploaded on failure.
- `build` (after `check`, all events): one Buildx build of `infra/docker/Dockerfile` (`APP_VERSION` = `X.Y.Z` on tags, else
  `X.Y.Z+<sha7>`), tagged `edgepong:ci` plus the metadata-action tags, exported as a tar artifact (`image`, 1 day). No push.
- `e2e` (after `build`, all events): loads that tar, starts `infra/dev/compose.e2e.yml` (`EDGEPONG_IMAGE=edgepong:ci`), asserts
  PID 1 runs as uid 1000 and owns its data dir, then Playwright (HTTPS via Caddy `tls internal`, CA trusted in an isolated NSS
  db). The spec reads the expected version from `/healthz` and rejects the `0.0.0+dev` default. On GitHub Actions the
  reporter `e2e/reporters/step-summary.ts` adds a results table (counts, failures, every test) to the job summary, next to
  the Vitest tables; its renderer is unit-tested by `pnpm test`.
- `publish` (after `e2e`, only push to `main` / `v*` tags; the only job with `packages: write`): loads the same tar and pushes
  every metadata tag to GHCR. It never builds.

Android APK build (`cap sync android` + Gradle, on tags) joins the pipeline in Phase 6 with the Capacitor shell.

## 7. Git and ADRs

- Commits follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):
  `<type>(<scope>): <summary>`, scope = module or package (`feat(matches): …`, `fix(identity): …`);
  breaking changes marked with `!` or a `BREAKING CHANGE:` footer.
- A decision that changes the architecture or stack is first written up as an ADR in `docs/adr/`.
- A PR for one module must not touch another module's internals (other than its `index.ts`).

## 8. New module template (for humans and AI)

1. `modules/<name>/domain/` — aggregates, events, repository ports.
2. `modules/<name>/application/{commands,queries,ports}/` — one use case per file.
3. `modules/<name>/infrastructure/` — `<name>.schema.ts`, Drizzle repositories, mappers.
4. `modules/<name>/interface/` — controller and WS handlers; DTOs only from `@edgepong/contracts`.
5. `modules/<name>/<name>.module.ts` and `index.ts` (public facade + event types).
6. Contracts in `packages/contracts/src/<name>/`; tests next to the code (`*.spec.ts`).
