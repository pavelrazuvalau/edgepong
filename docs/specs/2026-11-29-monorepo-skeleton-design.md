# Phase 2: Monorepo skeleton — design

- **Status:** Draft — awaiting approval · 2026-11-29
- **Roadmap:** PRD §7, Phase 2 — "Monorepo skeleton: packages, linters, depcruise, CI, Docker, empty modules"
  → outcome "green CI, `docker compose up`".
- **Requirements touched:** OP-1, OP-2, OP-4, OP-5, OP-6 (logger part), PL-1 (PWA shell), PL-3 (i18n
  infrastructure). Security headers from 04 §6 (XSS row).
- **Relies on:** ADR-0001 … ADR-0005, ADR-0010; docs 01, 03, 06, 07.

## 1. Intent

Later phases should only add code into places that already exist and are already checked. This phase
builds an empty but working product skeleton in which every rule of `06-engineering-rules.md` is
enforced by tooling, and every cross-cutting mechanism that is cheap now and expensive later
(config validation, logging with redaction, error codes, security headers, origin handling, migrations,
health) is proven end to end — from env to Docker to HTTPS e2e to CI on GitHub.

**Approach chosen: a walking skeleton.** One thin feature (health/version) crosses every layer and every
check. Alternatives considered:

| Approach | Trade-off | Verdict |
|---|---|---|
| **Walking skeleton** (chosen) | ~1.5× the work of tooling only; every mechanism from 06/07 proven working | chosen by the user: OP-4/5/6 are MVP musts, cheaper to lay into an empty project |
| Tooling only ("hello world" app) | faster; green CI checks almost nothing; redaction/CSP/origin land later under pressure of auth | rejected |
| Generators (Nx, Nest CLI) | imposes its own layout, conflicts with Turborepo choice, hexagonal modules and FSD | rejected |

## 2. Goals, non-goals, anti-goals

**Goals**

1. `pnpm install && pnpm turbo run lint typecheck test build` and `pnpm depcruise` pass locally and in CI.
2. `docker compose -f infra/compose.yml up -d` starts the app; `/healthz` and `/readyz` answer OK; the
   placeholder page shows the app version and server status.
3. The same image works behind nginx (example config) and behind the optional Caddy profile.
4. e2e (Playwright) runs over real HTTPS (Caddy `tls internal`) in CI and asserts the security headers.
5. `CLAUDE.md` "Commands" section is filled in.

**Non-goals (later phases)**

- Domain logic (Phase 3), auth and the CLI (Phase 4), leagues/matches/rating/notifications (Phase 5),
  WS channels, subscriptions and the scoreboard UI (Phase 6), tournaments (Phase 7).
- Capacitor/Android shell and the APK CI job — moved to Phase 4 (its outcome is "sign-in works on Web and APK").
- Backups (OP-3) and the `/readyz` backup-age check, `/metrics` (OP-9), `edgepong diag` (OP-8),
  client error intake (OP-7): their phases.
- Visual design: the placeholder page is unstyled beyond Tailwind defaults; the visual direction is set
  with frontend-design in Phase 6.

**Anti-goals** (a failure even if CI is green)

- Skeleton code that a later phase has to tear down instead of extending.
- A rule from 06 that is written down but not enforced by a tool (or a tool that cannot fail).
- Any secret or token reaching a log line.
- Security that depends on the reverse proxy being configured correctly (ADR-0010).

## 3. Constraints

- Node: current Active LTS (Node 26), installed via nvm, pinned in `.nvmrc`, `engines` and the Dockerfile.
- pnpm: installed standalone (corepack is no longer bundled with Node), version pinned in the root
  `packageManager` field; CI uses `pnpm/action-setup`.
- All dependency versions pinned exactly (no `^`); lockfile committed.
- Repo: public `github.com/pavelrazuvalau/edgepong`; image `ghcr.io/pavelrazuvalau/edgepong`.
- Work on branch `feat/monorepo-skeleton`; merged to `main` via a PR whose CI is green.

## 4. Design

### 4.1 Repository layout

As in 03 §2, minus Android:

```
edgepong/
├─ apps/server · apps/web
├─ packages/domain · packages/contracts · packages/auth-protocol · packages/config
├─ infra/ (docker/Dockerfile, compose.yml, nginx.conf.example, compose.caddy.yml, Caddyfile, dev/)
├─ e2e/
├─ .github/workflows/ci.yml · renovate.json
├─ pnpm-workspace.yaml · turbo.json · .nvmrc · .dependency-cruiser.cjs · eslint.config.js · .prettierrc
```

- `packages/config` holds the shared presets: `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `noImplicitOverride`), the ESLint flat preset, Vitest base config.
- Turborepo tasks: `lint`, `typecheck`, `test`, `build`, with caching; `depcruise` runs once at the root.

### 4.2 Enforcing 06 (the rules must be able to fail)

| Rule (06) | Tool | Proof it bites |
|---|---|---|
| §1 size signals | ESLint `max-lines` 300, `max-lines-per-function` 60, `complexity` 12, `max-params` 4 — all `warn`; tests, migrations, vectors, i18n excluded | config test or lint run on a fixture shows a warning, not an error |
| §2 server boundaries, cross-module only via `index.ts`, no cycles, `platform` ↛ `modules` | dependency-cruiser | a fixture directory with deliberate violations; a test runs depcruise on it and expects each rule to fire |
| §2 packages: `domain` has no deps, `contracts` → `zod` only, `auth-protocol` → `contracts` only, no Node/DOM APIs | dependency-cruiser + `package.json` deps + per-package `lib`/`types` in tsconfig | same fixture approach |
| §2 client FSD layers and slice `index.ts` | dependency-cruiser rules for `apps/web/src` | same fixture approach |
| §3 no `any` | `@typescript-eslint/no-explicit-any: error` | — |
| §3 strict TS flags | shared tsconfig | — |
| Nest decorators only in `interface/`, `infrastructure/`, `*.module.ts` | dependency-cruiser: `domain/` and `application/` must not import `@nestjs/*`, `drizzle-orm` | fixture |
| Conventional Commits 1.0.0 | written rule in CLAUDE.md and 06 §7 with the link; no commit hook in this phase (solo dev; reviewed in PRs) | — |
| §5 deterministic tests | Vitest `--sequence.shuffle` in CI with the seed printed; fake timers available in the shared Vitest config; Playwright `retries: 0` in CI | CI log shows the shuffle seed; `pnpm test --sequence.seed=<seed>` reproduces the order |

The fixtures live outside the real source tree (e.g. `tools/depcruise-fixtures/`) and are excluded from
the normal depcruise run.

### 4.3 Packages

- **`@edgepong/domain`** — zero dependencies. Contains only `shared/result.ts` (`Result<T, E>`, `ok`, `err`)
  and `shared/brand.ts` (`Brand<T, Name>`), with tests. Coverage threshold 90% configured now.
- **`@edgepong/contracts`** — depends on `zod` only:
  - `errors/`: the error catalog (`UPPER_SNAKE` codes) and the `ErrorResponse` schema
    `{ error: { code, message, traceId? } }`; initial codes: `VALIDATION_FAILED`, `NOT_FOUND`,
    `INTERNAL_ERROR`, `RATE_LIMITED`.
  - `health/`: `HealthResponse` (`status`, `version`, `commit`) and `ReadyResponse` (per-check status).
  - `realtime/`: the WS envelope `{ v: 1, type, id?, traceId? }` and `ping`/`pong` messages.
- **`@edgepong/auth-protocol`** — depends on `contracts` only: the protocol version constant
  `edgepong-auth-v1` and hand-written `base64url` encode/decode with tests (no Node `Buffer`, no DOM).
  Everything else arrives in Phase 4.

### 4.4 Server (`apps/server`)

NestJS on `@nestjs/platform-fastify`, layout as in 03 §3. Present in this phase:

- **`platform/config`** — env parsed by a Zod schema at startup; invalid config → the process exits with a
  readable message listing every problem. Variables:
  - `PUBLIC_ORIGIN` — required; `https://` unless the host is `localhost`/`127.0.0.1`; no path.
  - `TRUST_PROXY` — comma-separated IPs/CIDRs whose `X-Forwarded-For` is trusted; default empty (trust nobody).
  - `DATA_DIR` (default `/data`), `PORT` (default `3000`), `LOG_LEVEL` (default `info`).
  - `APP_VERSION`, `APP_COMMIT` — baked into the image at build time.
- **`platform/observability`** — `nestjs-pino`, JSON to stdout, fields from 07 §1 that exist in this phase:
  `time`, `level`, `app.version`, `app.commit`, `module`, `op`, `msg`, `reqId`, `traceId`, `durationMs`,
  `err.*`. Correlation via `AsyncLocalStorage`; `reqId` generated per request; `traceId` taken from
  `X-Trace-Id` when it is well-formed, otherwise absent. **ID format** (shared contract in
  `contracts/observability`): a type prefix + a UUID — `r_<uuid>`, `c_<uuid>`, `t_<uuid>`; the server
  generates UUIDv7, the client may send any UUID version (`crypto.randomUUID()`); 07 §1 examples are
  updated to this format. The redaction list from 07 §4 is configured now
  (paths for tokens, codes, signatures, keys, passphrases, `authorization` header, `/auth/*` bodies) and
  covered by the redaction test (06 §5 "Security" row). Startup logs version, commit, Node version and the
  redacted config summary.
- **`platform/http`** — `ZodValidationPipe` (`nestjs-zod`) and `AppExceptionFilter`: every error leaves
  as `ErrorResponse` with a catalog code; unknown exceptions → `INTERNAL_ERROR` (no stack to the client),
  logged at `error` with the cause chain.
- **`platform/database`** — `better-sqlite3` file `${DATA_DIR}/edgepong.db`, WAL mode, Drizzle client;
  Drizzle migrations run at startup before the server listens; a baseline migration exists so the
  mechanism is exercised. `UnitOfWork` and the UUIDv7 id generator are **not** added yet (first needed in
  Phase 4).
- **`platform/health`** — `GET /healthz` → `HealthResponse`; `GET /readyz` → DB writable, migrations at the
  expected version, free disk space in `DATA_DIR` above a threshold; `503` when any check fails.
- **HTTP layout** (agreed with the user): REST under `/api/*`; `/healthz`, `/readyz`, `/ws` at the root.
  An unknown `/api/...` path → JSON `NOT_FOUND`; this phase has no `/api` endpoints yet, only the prefix,
  the 404 behavior and its test.
- **`platform/static`** — serves the built `apps/web` (`index.html`, `display.html`, assets); any other
  non-`/api` GET falls back to `index.html`. The service worker's `navigateFallback` denylist excludes
  `/api`, `/healthz`, `/readyz`, `/ws`, `/display`.
- **Security headers** on every response (app-level, independent of the proxy):
  CSP from 04 §6 (`default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none';
  frame-ancestors 'none'; require-trusted-types-for 'script'`) **plus `trusted-types edgepong`**, plus
  whatever `style-src`/`connect-src`/`img-src`/`worker-src`/`manifest-src` the PWA needs, all `'self'`.
  Rationale: `navigator.serviceWorker.register()` is a Trusted Types sink in Chromium, so the client needs
  one named policy; no `default` policy is allowed. 04 §6 is updated with the final string; HSTS (`max-age=31536000`) only when
  `PUBLIC_ORIGIN` is HTTPS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- **Proxy handling** — Fastify `trustProxy` set from `TRUST_PROXY` only. The public origin is never derived
  from `Host`/`X-Forwarded-*`; anything needing the origin reads the config.
- **`platform/realtime`** — `@nestjs/platform-ws` adapter at `/ws`, answers `ping` with `pong` using the
  contracts envelope; nothing else. The upgrade is rejected when an `Origin` header is present and is not
  `PUBLIC_ORIGIN` or a Capacitor origin (`https://localhost`, `capacitor://localhost`, 04 §4.0); a missing
  `Origin` (non-browser client) is allowed — authentication arrives in Phase 4. Present now to de-risk the Fastify + `ws` wiring early.
- **`modules/`** — `identity`, `leagues`, `matches`, `rating`, `tournaments`, `notifications`, `audit`:
  each only `<name>.module.ts` and an empty `index.ts`, imported by `app.module.ts`. Layer folders appear
  with their first file.
- **Not present:** `platform/events`, `platform/backup`, `cli/`, client error intake, metrics.

### 4.5 Client (`apps/web`)

React + Vite + TypeScript, FSD layout from 03 §5, only the slices needed now:

- `app/` — providers: TanStack Query, React Router, i18next (English dictionary only).
- `pages/home` — the placeholder: product name, app version, server status from `GET /healthz`, response
  parsed with the `HealthResponse` schema from `@edgepong/contracts`; error state when the server is
  unreachable. All user-visible strings go through i18next.
- `shared/api` — a minimal typed HTTP client (sends `X-Trace-Id` with a fresh id per action);
  `shared/config`, `shared/i18n`.
- `display.html` → `src/display/` — a stub page ("Scoreboard — not connected"), no router, no Query, no
  i18n library; proves the second entry builds and stays small.
- Tailwind CSS configured; shadcn/ui initialised (config + `shared/ui` folder) but no components yet.
- PWA: `vite-plugin-pwa` with a manifest and a service worker that precaches the shell; placeholder icons.
- `shared/security/trusted-types.ts` — the single Trusted Types policy `edgepong`; its `createScriptURL`
  accepts only the service-worker URL(s) from a constant allowlist and throws otherwise. The SW is
  registered through it.
- No inline scripts or styles anywhere, so the CSP above holds; Trusted Types compatibility is checked by
  the e2e test (no CSP violations in the console).

### 4.6 Docker and deployment (ADR-0010)

- `infra/docker/Dockerfile`, multi-stage: install with the pnpm store cache → build all → production
  stage `node:26-slim` with only server production deps, the built server and the built web assets;
  runs the app as a non-root user (`edgepong`, UID/GID 1000). Data-dir permissions: the entrypoint, when
  started as root (the default), creates/`chown`s `DATA_DIR` and drops privileges with `setpriv`
  before starting Node — so `./data` created by Docker as root works on a clean machine; when the
  container is started with `user:` (non-root), it skips the chown and fails fast with a clear message if
  `DATA_DIR` is not writable. `EXPOSE 3000`; `HEALTHCHECK` on `/healthz`; `APP_VERSION`/`APP_COMMIT` as
  build args.
- `infra/compose.yml` — the app only (as in 03 §7), image `ghcr.io/pavelrazuvalau/edgepong:main` until
  v0.1; from v0.1 on the shipped compose pins the major tag (`:0`, later `:1`); port bound to `127.0.0.1:3000`, `./data:/data`,
  log rotation.
- `infra/nginx.conf.example` — TLS server block (Let's Encrypt paths), HTTP → HTTPS redirect,
  `proxy_pass` to `127.0.0.1:3000`, WebSocket upgrade headers for `/ws`, `X-Forwarded-For`.
- `infra/compose.caddy.yml` + `infra/Caddyfile` — optional Caddy override with automatic Let's Encrypt.
- `infra/dev/` — `mkcert` instructions/script for LAN testing from a phone, and the Caddy `tls internal`
  config used by e2e.

### 4.7 e2e (`e2e/`)

Playwright against the built image behind Caddy `tls internal` (compose file in `infra/dev/`),
`ignoreHTTPSErrors: true`. Tests:

- the home page loads over HTTPS and shows the version and "server OK";
- response headers: CSP (exact string), HSTS, `nosniff`, `Referrer-Policy`;
- no CSP or Trusted Types violations in the console;
- `/display.html` loads;
- `/healthz` 200, `/readyz` 200.

### 4.8 CI (`.github/workflows/ci.yml`)

Triggers: push to `main`, pull requests, tags `v*`. Jobs:

1. **check** — Node from `.nvmrc`, pnpm, `pnpm install --frozen-lockfile`, Turborepo cache,
   `turbo run lint typecheck test`, `pnpm depcruise` (including the fixture test), `turbo run build`.
2. **image** — build the Docker image (Buildx with GitHub cache); push to `ghcr.io` only from `main`
   (`main` + `sha-<short>` tags) and on `v*` tags (`X.Y.Z`, `X.Y`, `X`).
   **Versioning:** the root `package.json` version is the product version (`0.0.0` in this phase);
   `APP_VERSION` = that version on tag builds and `<version>+<short-sha>` otherwise; `APP_COMMIT` = full SHA;
   local builds without git info use `0.0.0+dev` / `unknown`.
3. **e2e** — on pull requests: build the image, start it behind Caddy `tls internal`, run Playwright;
   upload the report on failure.

`renovate.json` is committed (pinned versions, grouped updates, weekly schedule); installing the Renovate
GitHub app is the user's action.

### 4.9 Tests in this phase (TDD for behavior code)

| What | Level |
|---|---|
| `Result`, `Brand`, `base64url` | unit (domain / auth-protocol) |
| config: missing `PUBLIC_ORIGIN`, `http://` non-localhost rejected, localhost allowed, `TRUST_PROXY` parsing | unit |
| redaction: known secrets fed through the logger never appear | unit (06 §5) |
| `AppExceptionFilter`: validation error → `VALIDATION_FAILED` 400; unknown error → `INTERNAL_ERROR` 500 without stack | API (Fastify inject) |
| `/healthz`, `/readyz` (incl. `503` when the DB is not writable), responses match the contracts schemas | API |
| security headers present; HSTS absent for a localhost HTTP origin | API |
| unknown `/api/x` → JSON `NOT_FOUND`; unknown `/some/page` → `index.html` | API |
| `/ws` upgrade with a foreign `Origin` rejected; `PUBLIC_ORIGIN` and missing `Origin` accepted | API |
| `data` dir owned by root on a clean machine → container starts, `/readyz` 200 | e2e (CI) |
| `X-Forwarded-For` ignored from an untrusted peer, used from a trusted one; `Host` does not change anything origin-related | API |
| WS `ping` → `pong` | API (`ws` client) |
| migrations applied on startup to a temp-file DB | infrastructure |
| depcruise fixtures: each boundary rule fires | tooling |
| placeholder page: renders version and status; error state | client (Testing Library) |
| HTTPS, headers, CSP violations | e2e |

### 4.10 Docs updated in the same change

- `CLAUDE.md` — "Commands" section (install, dev, test, lint, depcruise, build, docker, e2e, mkcert).
- Already updated together with this spec: `/api` prefix (04 §7, 03 §3.3, 07, 01), CSP with
  `trusted-types edgepong` (04 §6), correlation ID format (07 §1).
- `docs/03-architecture.md`, `docs/06-engineering-rules.md` — only where the implementation differs from
  what they describe (e.g. the fixture location, the exact env variable list); `docs/02-prd.md` OP-5 lists
  the final variable names.

## 5. Decisions made in this design (assistant's calls, open to correction)

- Android shell and APK CI job move to Phase 4 (agreed with the user).
- REST under `/api` (agreed with the user).
- After the first image push, make the GHCR package public via `gh` (agreed with the user); if the API
  does not allow it, the user flips it once in the package settings.
- Data dir: root entrypoint `chown`s `DATA_DIR`, then drops to UID 1000 via `setpriv`.
- CSP gains `trusted-types edgepong`; one named policy, no `default`.
- Image tag `:main` until v0.1, then the major tag; `APP_VERSION` = `<version>+<short-sha>` off-tag.
- Correlation IDs: prefix + UUID; `/ws` rejects a foreign `Origin`, allows a missing one.
- A minimal WS `ping`/`pong` is included now to de-risk Fastify + `ws`; channels stay in Phase 6.
- `UnitOfWork`, UUIDv7, `EventBus`, CLI are deferred to their first consumer (Phase 4/5), so this phase
  contains no unused abstractions.
- `auth-protocol` gets only the version constant and `base64url`, so the package is real and its
  boundaries are checked.
- Conventional Commits 1.0.0 is a written rule (CLAUDE.md, 06 §7, agreed with the user); not enforced by a commit hook (solo developer; PR review covers it).
- Test rules "red first, failure paths, deterministic, flaky = broken" added to 06 §5 and CLAUDE.md (agreed with the user).
- After the first green CI on `main`, offer the user branch protection on `main` (required `check` job) —
  an outward-facing setting, applied only with their confirmation.

## 6. Left to the builder

Exact library versions; the depcruise rule syntax and fixture shape; how the baseline migration is
produced; the disk-space threshold for `/readyz`; the exact Turborepo pipeline; the placeholder icons;
the Caddy/compose file details for e2e.

## 7. Done when

- CI is green on the PR (check, image, e2e) and on `main` after merge; the image is in `ghcr.io`.
- `docker compose -f infra/compose.yml up -d` on a clean machine → `/readyz` 200, the page shows the version.
- Every row of §4.2 has a failing-fixture proof.
- `CLAUDE.md` Commands are filled in and each command was run.
