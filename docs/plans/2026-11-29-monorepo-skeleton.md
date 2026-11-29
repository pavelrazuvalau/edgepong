# Phase 2: Monorepo skeleton — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an empty but working EdgePong skeleton — every rule of `06` enforced by tooling, one thin
health/version feature crossing every layer, Docker image behind HTTPS, green CI on GitHub.

**Architecture:** pnpm + Turborepo monorepo of ESM TypeScript packages. NestJS (Fastify adapter) server
with `platform/*` infrastructure and empty bounded-context modules; React + Vite PWA client in FSD
layout; one Docker image serving API + SPA; Caddy `tls internal` in front of it for e2e.

**Tech Stack:** Node 26, pnpm, Turborepo, TypeScript strict, ESLint flat + typescript-eslint, Prettier,
dependency-cruiser, Vitest (+ `unplugin-swc` for Nest), Playwright, NestJS + `@nestjs/platform-fastify`
+ `@nestjs/platform-ws`, `nestjs-zod`, `nestjs-pino`, `uuid` (v7), Drizzle + `better-sqlite3`, React,
Vite, `vite-plugin-pwa`, TanStack Query, React Router, i18next, Tailwind CSS v4, shadcn/ui, Docker,
GitHub Actions.

**Spec:** [`docs/specs/2026-11-29-monorepo-skeleton-design.md`](../specs/2026-11-29-monorepo-skeleton-design.md)
— read it together with this plan. Requirement IDs: OP-1, OP-2, OP-4, OP-5, OP-6, PL-1, PL-3.

## Global Constraints

- Node **26** (Active LTS): `.nvmrc` = `26`, root `engines.node` = `>=26 <27`, Docker base `node:26-slim`.
- pnpm installed standalone (`npm i -g pnpm@<latest>`), pinned in root `packageManager`; CI uses `pnpm/action-setup`.
- Every dependency pinned exactly (no `^`/`~`); `pnpm-lock.yaml` committed; root `.npmrc` has `save-exact=true`.
- All packages `"type": "module"`. Server and packages: `module`/`moduleResolution` `NodeNext`, relative
  imports end in `.js`. Web: `moduleResolution: Bundler`.
- Shared tsconfig flags: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`.
- `@typescript-eslint/no-explicit-any: error`; size rules `warn` only: `max-lines` 300 (skip blank+comments),
  `max-lines-per-function` 60, `complexity` 12, `max-params` 4; excluded: `**/*.spec.ts(x)`, `**/__vectors__/**`,
  `apps/server/drizzle/**`, `**/i18n/**/*.json`.
- REST under `/api/*`; `/healthz`, `/readyz`, `/ws` at the root; everything else → SPA.
- Env: `PUBLIC_ORIGIN` (required; `https://` unless host is `localhost`/`127.0.0.1`; no path), `TRUST_PROXY`
  (comma list of IPs/CIDRs, default empty), `DATA_DIR` (`/data`), `PORT` (`3000`), `LOG_LEVEL` (`info`),
  `APP_VERSION` (`0.0.0+dev`), `APP_COMMIT` (`unknown`).
- CSP (exact, the e2e asserts it):
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types edgepong`
- Other headers: `Strict-Transport-Security: max-age=31536000` only when `PUBLIC_ORIGIN` is HTTPS;
  `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`.
- Correlation IDs: `r_<uuid>` (request), `c_<uuid>` (WS connection), `t_<uuid>` (trace); server generates UUIDv7.
- Error codes (initial): `VALIDATION_FAILED`, `NOT_FOUND`, `INTERNAL_ERROR`, `RATE_LIMITED`.
- Tests: red first for the right reason; failure paths explicit; no real time/random/network, no sleeps,
  temp-file DB per test; CI runs Vitest with `--sequence.shuffle --sequence.seed=$GITHUB_RUN_ID` and
  echoes the seed; Playwright `retries: 0` in CI.
- Commits: Conventional Commits 1.0.0, scope = package/module (`build`, `ci`, `feat(server)`, `feat(web)`, …),
  trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Image `ghcr.io/pavelrazuvalau/edgepong`; compose uses tag `:main` until v0.1.

## Review Focus

1. **`PUBLIC_ORIGIN` spellings** — `https://EdgePong.Example.com:443/` must normalize to `https://edgepong.example.com`
   (accepted); `https://edgepong.example.com/app` (path) and `ftp://…` rejected; `http://localhost:5173` accepted.
   Pinned in Task 6.
2. **Hostile `X-Trace-Id`** — 10 kB value, newline/`"` injection, wrong prefix → dropped, never echoed raw into
   a log line. Pinned in Task 7.
3. **Path edges of the HTTP layout** — `/api` and `/api/` → JSON `NOT_FOUND`; `/apix` and `/admin/invites`
   → `index.html`; `/display/table/7` → `display.html`; `/healthz/` behaves like `/healthz`. Pinned in Task 10.
4. **Stale client after upgrade** — `index.html`, `display.html`, `sw.js`, `manifest.webmanifest` served with
   `Cache-Control: no-cache`; hashed `/assets/*` with `public, max-age=31536000, immutable`. Pinned in Task 10.
5. **Garbage on `/ws`** — non-JSON, unknown `type`, 1 MB frame → no crash, connection stays usable (or closes with
   1009 for oversize), next `ping` still answered. Pinned in Task 11.

---

### Task 1: Toolchain and workspace root

**Files:**
- Create: `.nvmrc`, `.npmrc`, `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.prettierrc.json`,
  `.prettierignore`, `eslint.config.js`
- Create: `packages/config/package.json` (`@edgepong/config`), `packages/config/tsconfig.base.json`,
  `packages/config/tsconfig.node.json`, `packages/config/tsconfig.web.json`, `packages/config/eslint.js`,
  `packages/config/vitest.base.ts`
- Create: `tools/arch-tests/package.json` (`@edgepong/arch-tests`), `tools/arch-tests/vitest.config.ts`,
  `tools/arch-tests/fixtures/lint/{too-long.ts,uses-any.ts}`, `tools/arch-tests/src/eslint-rules.spec.ts`
- Modify: `.gitignore` (add `.e2e-data/`, `*.tsbuildinfo`)

**Interfaces:**
- Produces: root scripts `lint`, `typecheck`, `test`, `build`, `format:check`, `depcruise` (placeholder until Task 5),
  `test:ci`; Turborepo tasks `lint`, `typecheck`, `test` (dependsOn `^build`), `build` (dependsOn `^build`,
  outputs `dist/**`); `@edgepong/config` exports `./tsconfig.*.json`, `./eslint` (a flat-config array factory
  `edgepongEslint(): Linter.Config[]`), `./vitest` (`baseVitestConfig: UserConfig`, with `restoreMocks: true`,
  `unstubGlobals: true`, `unstubEnvs: true`).

- [ ] **Step 1:** `nvm install 26 && nvm use 26`; `npm i -g pnpm@latest`; record versions (`node -v`, `pnpm -v`).
  Write `.nvmrc` (`26`), `.npmrc` (`save-exact=true`, `engine-strict=true`), root `package.json`
  (`"private": true`, `"version": "0.0.0"`, `"type": "module"`, `packageManager: "pnpm@<version>"`, engines),
  `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tools/*`, `e2e`).
- [ ] **Step 2:** Write `packages/config` presets and root `eslint.config.js` that uses `edgepongEslint()`
  (typescript-eslint type-aware, the size rules and exclusions from Global Constraints, Prettier compat);
  `turbo.json`; Prettier config (`singleQuote`, `printWidth: 100`).
- [ ] **Step 3: failing test** `tools/arch-tests/src/eslint-rules.spec.ts` using the `ESLint` Node API:
  - `it('reports size limits as warnings, not errors')` — lint `fixtures/lint/too-long.ts` (a 320-line
    file with a 70-line function); expect messages with `ruleId` `max-lines` and `max-lines-per-function`,
    each `severity === 1`, and `errorCount === 0`.
  - `it('rejects explicit any as an error')` — lint `uses-any.ts`; expect `ruleId`
    `@typescript-eslint/no-explicit-any`, `severity === 2`.
  - `it('does not apply size limits to spec files')` — lint a 320-line `*.spec.ts` fixture; no `max-lines`.
  Fixtures are excluded from the root lint run (`ignores: ['tools/arch-tests/fixtures/**']`) but the test
  lints them with `ignore: false`.
- [ ] **Step 4:** `pnpm install && pnpm --filter @edgepong/arch-tests test` → FAIL until the preset is wired
  correctly (expected first failure: rule not reported / wrong severity). Fix the config, rerun → PASS.
- [ ] **Step 5:** `pnpm lint && pnpm format:check` → exit 0.
- [ ] **Step 6: Commit** `build: add pnpm/turborepo workspace, shared ts/eslint/vitest presets`

### Task 2: `@edgepong/domain` — Result and Brand

**Files:**
- Create: `packages/domain/{package.json,tsconfig.json,vitest.config.ts}`, `packages/domain/src/index.ts`,
  `packages/domain/src/shared/result.ts`, `packages/domain/src/shared/brand.ts`, `…/shared/result.spec.ts`,
  `…/shared/brand.spec.ts`

**Interfaces:**
- Produces (exported from `@edgepong/domain`):
  ```ts
  export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
  export function ok<T>(value: T): Result<T, never>;
  export function err<E>(error: E): Result<never, E>;
  export type Brand<T, Name extends string> = T & { readonly __brand: Name };
  ```
- `package.json`: no `dependencies`; `exports` → `./dist/index.js` + types; tsconfig `lib: ["ES2023"]`, `types: []`
  (no Node, no DOM). Coverage thresholds 90% (lines, branches, functions, statements) in `vitest.config.ts`.

- [ ] **Step 1: failing tests** — `ok(5)` → `{ok: true, value: 5}`; `err('E')` → `{ok: false, error: 'E'}`;
  narrowing compiles (`if (r.ok) r.value` / `else r.error`, checked with `expectTypeOf`); a `Brand<string,'A'>`
  is not assignable to `Brand<string,'B'>` (`// @ts-expect-error` in a type test).
- [ ] **Step 2:** `pnpm --filter @edgepong/domain test` → FAIL (module not found).
- [ ] **Step 3:** Implement `result.ts`, `brand.ts`, re-export from `index.ts`.
- [ ] **Step 4:** `pnpm --filter @edgepong/domain test -- --coverage && pnpm --filter @edgepong/domain typecheck` → PASS, coverage ≥ 90%.
- [ ] **Step 5: Commit** `feat(domain): add Result and Brand primitives`

### Task 3: `@edgepong/contracts` — errors, health, realtime, correlation IDs

**Files:**
- Create: `packages/contracts/{package.json,tsconfig.json,vitest.config.ts}`, `src/index.ts`,
  `src/errors/{error-code.ts,error-response.ts}`, `src/health/{health-response.ts,ready-response.ts}`,
  `src/realtime/{envelope.ts,ping.ts}`, `src/observability/correlation-id.ts`, a `*.spec.ts` next to each.

**Interfaces:**
- Produces (all exported from `@edgepong/contracts`; schema and inferred type share the name):
  ```ts
  export const ErrorCode: z.ZodEnum<['VALIDATION_FAILED','NOT_FOUND','INTERNAL_ERROR','RATE_LIMITED']>;
  export const ErrorResponse: /* { error: { code: ErrorCode; message: string; traceId?: TraceId } } */;
  export const HealthResponse: /* { status: 'ok'; version: string; commit: string } */;
  export const CheckResult: /* { status: 'ok' | 'fail'; detail?: string } */;
  export const ReadyResponse: /* { status: 'ready' | 'not-ready'; checks: { database: CheckResult; migrations: CheckResult; diskSpace: CheckResult } } */;
  export const WsEnvelope: /* { v: 1; type: string; id?: string; traceId?: TraceId } (passthrough) */;
  export const PingMessage: /* WsEnvelope & { type: 'ping' } */;
  export const PongMessage: /* WsEnvelope & { type: 'pong' } */;
  export const TraceId, RequestId, ConnectionId: /* z.string().regex(/^t_|r_|c_ + lowercase UUID (any version)$/) */;
  export const CORRELATION_ID_MAX_LENGTH = 38;
  ```
- Depends on `zod` only (exact version); tsconfig `lib: ["ES2023"]`, `types: []`.

- [ ] **Step 1: failing tests** — each schema: one valid sample parses; invalid samples rejected:
  unknown error code; `HealthResponse` with `status: 'down'`; `ReadyResponse` missing a check; envelope with
  `v: 2`; `TraceId` rejects `t_` + non-UUID, uppercase UUID, `r_<uuid>`, a 10 000-char string, a value with `\n`;
  accepts `t_` + `crypto.randomUUID()` output and a UUIDv7 literal.
- [ ] **Step 2:** run → FAIL (module not found).
- [ ] **Step 3:** Implement the schemas.
- [ ] **Step 4:** `pnpm --filter @edgepong/contracts test typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(contracts): add error catalog, health, realtime envelope and correlation id schemas`

### Task 4: `@edgepong/auth-protocol` — version and base64url

**Files:**
- Create: `packages/auth-protocol/{package.json,tsconfig.json,vitest.config.ts}`, `src/index.ts`,
  `src/version.ts`, `src/encoding/base64url.ts`, `src/encoding/base64url.spec.ts`

**Interfaces:**
- Produces: `export const AUTH_PROTOCOL_VERSION = 'edgepong-auth-v1';`
  `export function encodeBase64Url(bytes: Uint8Array): string;`
  `export function decodeBase64Url(text: string): { ok: true; value: Uint8Array } | { ok: false; error: 'INVALID_BASE64URL' };`
  (a local union, not `Result` from `@edgepong/domain`: the boundary allows only `contracts`).
- Dependencies: `@edgepong/contracts` (workspace) only; tsconfig `lib: ["ES2023"]`, `types: []`.

- [ ] **Step 1: failing tests** — RFC 4648 §10 vectors (`''`, `f`, `fo`, `foo`, `foob`, `fooba`, `foobar`) in the
  URL alphabet without padding; bytes `[0xfb, 0xff]` → `-_8`; round-trip of all 256 byte values; decode rejects
  `+`, `/`, `=`, whitespace and length ≡ 1 (mod 4).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Implement by hand (lookup table; no `Buffer`, `atob`, `btoa`).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(auth-protocol): add protocol version and base64url codec`

### Task 5: dependency-cruiser boundaries with failing fixtures

**Files:**
- Create: `.dependency-cruiser.cjs`, `tools/arch-tests/src/depcruise-rules.spec.ts`,
  `tools/arch-tests/fixtures/depcruise/**` (mini trees mirroring real paths: `apps/server/src/modules/{a,b}/…`,
  `apps/server/src/platform/…`, `packages/{domain,contracts,auth-protocol}/src/…`, `apps/web/src/{app,pages,widgets,features,entities,shared}/…`)
- Modify: root `package.json` script `depcruise` → `depcruise apps packages --config .dependency-cruiser.cjs`

**Interfaces:**
- Produces: rule names (the test asserts them; later phases reference them in reviews):
  `no-circular`, `module-only-via-index`, `domain-pure`, `application-no-framework`, `infrastructure-allowed`,
  `interface-allowed`, `platform-not-modules`, `pkg-domain-no-deps`, `pkg-contracts-zod-only`,
  `pkg-auth-protocol-contracts-only`, `pkg-no-node-builtins`, `fsd-layer-order`, `fsd-no-same-layer-slices`,
  `fsd-slice-via-index`. Paths in rules are unanchored (`(^|/)apps/server/src/modules/…`) so they match both
  the real tree and the fixtures.

- [ ] **Step 1: failing test** `depcruise-rules.spec.ts` — runs `cruise()` (dependency-cruiser API) on
  `fixtures/depcruise` with the real config; `it.each` over every rule name above: the fixture file
  `fixtures/depcruise/violations/<rule>.…` produces a violation with that rule name; plus
  `it('reports nothing for the clean fixture tree')` on `fixtures/depcruise/clean`.
- [ ] **Step 2:** run → FAIL (config missing).
- [ ] **Step 3:** Write the rules (06 §2 verbatim: domain → only `@edgepong/domain` + same `domain/`; application →
  own domain/ports + `@edgepong/domain` + `@edgepong/contracts`; no `@nestjs/*`/`drizzle-orm` in `domain/`,
  `application/`; cross-module only through `modules/<x>/index.ts`; FSD order
  `app → pages → widgets → features → entities → shared`). Exclude `tools/arch-tests/fixtures` from the root run.
- [ ] **Step 4:** run → PASS; `pnpm depcruise` → no violations.
- [ ] **Step 5: Commit** `build: enforce architecture boundaries with dependency-cruiser`

### Task 6: Server bootstrap, config and empty modules

**Files:**
- Create: `apps/server/{package.json,tsconfig.json,tsconfig.build.json,.swcrc,vitest.config.ts}`,
  `src/main.ts`, `src/app.module.ts`, `src/bootstrap/create-app.ts`,
  `src/platform/config/{config.schema.ts,load-config.ts,config.module.ts,app-config.token.ts}`,
  `src/platform/config/load-config.spec.ts`,
  `src/modules/{identity,leagues,matches,rating,tournaments,notifications,audit}/{<name>.module.ts,index.ts}`,
  `test/helpers/test-app.ts`, `test/bootstrap.api.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface AppConfig { publicOrigin: string; isHttps: boolean; trustProxy: readonly string[];
    dataDir: string; port: number; logLevel: 'fatal'|'error'|'warn'|'info'|'debug'|'trace';
    appVersion: string; appCommit: string; }
  export function loadConfig(env: Readonly<Record<string, string | undefined>>): Result<AppConfig, string[]>;
  export const APP_CONFIG: unique symbol;            // Nest injection token
  export interface CreateAppOptions { webRoot?: string; logStream?: NodeJS.WritableStream;
    extraModules?: Type[]; }                         // extraModules: test-only controllers
  export function createApp(config: AppConfig, options?: CreateAppOptions): Promise<NestFastifyApplication>;
  // test/helpers/test-app.ts
  export function testConfig(overrides?: Partial<AppConfig>): AppConfig;  // dataDir = fresh mkdtemp dir
  export function startTestApp(overrides?: Partial<AppConfig>, options?: CreateAppOptions):
    Promise<{ app: NestFastifyApplication; logs: () => Record<string, unknown>[]; close(): Promise<void> }>;
  ```
- `main.ts`: `loadConfig(process.env)`; on error prints each message to stderr and `process.exit(1)`; else
  `createApp` → `listen({ port, host: '0.0.0.0' })`.
- Build: SWC (`swc src -d dist --strip-leading-paths`), decorator metadata on; `typecheck` = `tsc --noEmit`;
  Vitest with `unplugin-swc`.

- [ ] **Step 1: failing tests** `load-config.spec.ts`:
  - missing `PUBLIC_ORIGIN` → `err` containing `PUBLIC_ORIGIN is required`;
  - `http://edgepong.example.com` → `err` (`PUBLIC_ORIGIN must use https unless the host is localhost`);
  - `http://localhost:5173`, `http://127.0.0.1:3000` → `ok`, `isHttps: false`;
  - `https://EdgePong.Example.com:443/` → `ok`, `publicOrigin: 'https://edgepong.example.com'`, `isHttps: true`;
  - `https://edgepong.example.com/app`, `ftp://x` → `err`;
  - `TRUST_PROXY=' 10.0.0.0/8, 172.16.0.1 '` → `['10.0.0.0/8','172.16.0.1']`; `TRUST_PROXY='nope'` → `err`;
  - defaults: `dataDir '/data'`, `port 3000`, `logLevel 'info'`, `appVersion '0.0.0+dev'`, `appCommit 'unknown'`;
  - several problems at once → all messages returned.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement `config.schema.ts` / `load-config.ts`. **Step 4:** PASS.
- [ ] **Step 5: failing test** `bootstrap.api.spec.ts` — `startTestApp()` boots; `app.get(MatchesModule)` resolves
  for each of the 7 modules (all imported by `AppModule`). Run → FAIL; implement `create-app.ts`
  (`FastifyAdapter` with `trustProxy: config.trustProxy.length ? [...config.trustProxy] : false`), modules,
  `app.module.ts`; run → PASS.
- [ ] **Step 6:** `pnpm --filter @edgepong/server typecheck lint build` and `pnpm depcruise` → exit 0.
- [ ] **Step 7: Commit** `feat(server): bootstrap nest/fastify app with validated config and empty modules`

### Task 7: Observability — logger, correlation, redaction

**Files:**
- Create: `apps/server/src/platform/observability/{logger.module.ts,logger-options.ts,redaction.ts,
  correlation-context.ts,correlation.middleware.ts,ids.ts}` and specs `redaction.spec.ts`,
  `correlation.api.spec.ts`; Modify: `create-app.ts` (use the logger, `bufferLogs: true`)

**Interfaces:**
- Produces:
  ```ts
  export const REDACT_PATHS: readonly string[];   // 07 §4: req.headers.authorization, req.headers.cookie,
    // *.inviteCode, *.code, *.session, *.token, *.displayToken, *.shareToken, *.nonce, *.signature,
    // *.publicKey, *.privateKey, *.recoveryKey, *.recoveryFile, *.passphrase, req.body (for /api/auth/*)
  export function buildLoggerOptions(config: AppConfig, stream?: NodeJS.WritableStream): Params; // nestjs-pino
  export interface Correlation { reqId: string; traceId?: string; connId?: string }
  export function runWithCorrelation<T>(c: Correlation, fn: () => T): T;
  export function currentCorrelation(): Correlation | undefined;
  export function newRequestId(): string;      // 'r_' + uuidv7()
  export function newConnectionId(): string;   // 'c_' + uuidv7()
  ```
- Every line: `app: { version, commit }`; `reqId`, `traceId` via pino `mixin` from `currentCorrelation()`;
  completion line at `debug` with `durationMs`; `> 500 ms` at `warn`. Startup line (`info`, `msg: 'server started'`)
  with `node`, `app` and a `config` summary `{ publicOrigin, port, dataDir, logLevel, trustProxyCount }`.
  The header `X-Trace-Id` is accepted only if `TraceId.safeParse` succeeds (Task 3), otherwise ignored.

- [ ] **Step 1: failing test** `redaction.spec.ts` — logger built with `buildLoggerOptions` into an in-memory
  stream; log objects containing each secret field above (nested at depth 1 and 2, plus an `authorization`
  header) with value `SECRET-<field>`; assert the joined output contains none of the `SECRET-` strings
  and contains `[Redacted]`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: failing test** `correlation.api.spec.ts` (via `startTestApp` + `inject`, `LOG_LEVEL=debug`):
  - a request's log lines all share one `reqId` matching `RequestId`;
  - valid `X-Trace-Id: t_<uuid>` → appears as `traceId` on the request's lines;
  - hostile values (`'x'.repeat(10_000)`, `"t_abc\n{\"level\":60}"`, `r_<uuid>`) → no `traceId` field and the raw
    value is absent from all output;
  - startup line has `msg: 'server started'`, `app.version`, `app.commit`, `node`, and `config` with exactly the keys
    `publicOrigin`, `port`, `dataDir`, `logLevel`, `trustProxyCount`.
- [ ] **Step 6:** run → FAIL; implement middleware/mixin; run → PASS.
- [ ] **Step 7: Commit** `feat(server): structured logging with correlation ids and redaction`

### Task 8: HTTP platform — error filter, validation, security headers, proxy trust

**Files:**
- Create: `apps/server/src/platform/http/{app-exception.filter.ts,app-error.ts,zod-validation.pipe.ts,
  security-headers.ts,http.module.ts}`; tests `test/http-errors.api.spec.ts`, `test/security-headers.api.spec.ts`,
  `test/trust-proxy.api.spec.ts`; test-only controllers in `test/helpers/probe.controller.ts`
  (`POST /api/__probe/echo` validated by a Zod DTO, `GET /api/__probe/boom` throws, `GET /api/__probe/ip` returns `req.ip`)

**Interfaces:**
- Produces:
  ```ts
  export class AppError extends Error { constructor(readonly code: ErrorCode, message: string, readonly status: number, options?: { cause?: unknown }) }
  export const CONTENT_SECURITY_POLICY: string;   // exactly the Global Constraints string
  export function securityHeaders(config: AppConfig): Readonly<Record<string, string>>;
  ```
- Filter: `ZodValidationException` → 400 `VALIDATION_FAILED`; `AppError` → its status/code; Nest 404 →
  `NOT_FOUND`; anything else → 500 `INTERNAL_ERROR`, message `Internal error`, no stack; body always
  `ErrorResponse` with `traceId` when present; logged at `warn` (4xx) / `error` (5xx, with `err.cause` chain).
- Headers applied in a Fastify `onSend` hook to every response (including 404s and static files).

- [ ] **Step 1: failing tests**
  - `http-errors`: invalid echo body → 400, body parses as `ErrorResponse`, `code: 'VALIDATION_FAILED'`;
    `boom` → 500 `INTERNAL_ERROR`, body has no `stack`/original message, log line level 50 with `err.code`;
    `GET /api/nope` → 404 JSON `NOT_FOUND`; `traceId` echoed in the error body when sent.
  - `security-headers`: with `publicOrigin https://edgepong.example.com` → CSP equals `CONTENT_SECURITY_POLICY` (and the
    literal string), HSTS `max-age=31536000`, `nosniff`, `no-referrer`, on 200 and on 404; with
    `http://localhost:3000` → no HSTS; request with `Host: evil.example` and `X-Forwarded-Proto: http` → headers unchanged.
  - `trust-proxy`: `inject({ remoteAddress: '10.0.0.5', headers: { 'x-forwarded-for': '203.0.113.7' } })` →
    `ip` is `10.0.0.5` with `trustProxy: []` and `203.0.113.7` with `trustProxy: ['10.0.0.0/8']`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(server): error catalog responses, security headers, explicit proxy trust`

### Task 9: Database, migrations and health endpoints

**Files:**
- Create: `apps/server/src/platform/database/{database.module.ts,sqlite.ts,migrate.ts,migration-status.ts}`,
  `apps/server/drizzle.config.ts`, `apps/server/drizzle/0000_baseline.sql` + `drizzle/meta/_journal.json`
  (generated with `drizzle-kit generate --custom --name baseline`; body: a comment + `SELECT 1;`),
  `apps/server/src/platform/health/{health.module.ts,health.controller.ts,readiness-check.ts,
  database.check.ts,migrations.check.ts,disk-space.check.ts}`; tests `src/platform/database/migrate.spec.ts`,
  `src/platform/health/database.check.spec.ts`, `test/health.api.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export function openDatabase(dataDir: string): { sqlite: Database; db: BetterSQLite3Database };
    // file `${dataDir}/edgepong.db`; pragmas journal_mode=WAL, foreign_keys=ON, busy_timeout=5000
  export function runMigrations(db: BetterSQLite3Database, migrationsFolder: string): void;
  export function migrationStatus(sqlite: Database, migrationsFolder: string): { applied: number; expected: number };
  export interface ReadinessCheck { readonly name: 'database' | 'migrations' | 'diskSpace'; run(): Promise<CheckResult> }
  export const READINESS_CHECKS: unique symbol;       // multi-provider token, overridable in tests
  export const MIN_FREE_DISK_BYTES = 256 * 1024 * 1024;
  ```
- Migrations run in `DatabaseModule` `onModuleInit`, i.e. before `listen`. Database check = `BEGIN IMMEDIATE; ROLLBACK`.
- `GET /healthz` → 200 `HealthResponse` (`version`/`commit` from config); `GET /readyz` → 200 `ready` or 503 `not-ready`
  with every check listed. Both outside `/api`, excluded from the `/api` 404 handling.

- [ ] **Step 1: failing tests**
  - `migrate.spec`: fresh temp dir → after `runMigrations`, `migrationStatus` = `{applied: 1, expected: 1}`, `edgepong.db`
    exists and `PRAGMA journal_mode` = `wal`; running twice is a no-op.
  - `database.check.spec`: writable DB → `ok`; DB opened with `{ readonly: true }` → `fail` with a `detail`.
  - `health.api`: `/healthz` 200 and parses as `HealthResponse` with `testConfig().appVersion`; `/readyz` 200 `ready`;
    with `READINESS_CHECKS` overridden by one failing check → 503, `status: 'not-ready'`, failing check named;
    `/healthz/` (trailing slash) → 200.
  - startup with an unwritable `dataDir` (`chmod 0o500` temp dir; skip when `process.getuid?.() === 0`) → `createApp`
    rejects and a log line at `error` says `data directory not writable` with `dataDir`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(server): sqlite with startup migrations, /healthz and /readyz (OP-2, OP-4)`

### Task 10: Static serving and the HTTP layout

**Files:**
- Create: `apps/server/src/platform/static/{static.module.ts,static-routes.ts,cache-policy.ts}`,
  `test/static.api.spec.ts`, `test/fixtures/web/{index.html,display.html,sw.js,manifest.webmanifest,assets/app-abc123.js}`

**Interfaces:**
- Consumes: `CreateAppOptions.webRoot` (Task 6). Default in production: `<server dist>/../web` (the Dockerfile puts the
  built web there; Task 14).
- Produces: `export function cacheControlFor(path: string): string;`

- [ ] **Step 1: failing tests** (`startTestApp(undefined, { webRoot: fixtures/web })`):
  - `/` and `/admin/invites`, `/apix` → 200 `text/html`, body of `index.html`;
  - `/display/table/7`, `/display/match/1` → body of `display.html`;
  - `/api`, `/api/`, `/api/unknown` → 404 JSON `NOT_FOUND` (never HTML);
  - `/assets/app-abc123.js` → `Cache-Control: public, max-age=31536000, immutable`;
    `/`, `/display/table/7`, `/sw.js`, `/manifest.webmanifest` → `Cache-Control: no-cache`;
  - missing asset `/assets/missing.js` → 404 (not `index.html`);
  - security headers present on the HTML response.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement with `@fastify/static` (`wildcard: false`) + a not-found handler that
  splits `/api` (JSON 404), `/assets/` (plain 404), `/display/*` (`display.html`) and the rest (`index.html`) for GET/HEAD.
- [ ] **Step 4:** PASS. **Step 5: Commit** `feat(server): serve the SPA and scoreboard entry with an /api-aware fallback`

### Task 11: Realtime — `/ws` ping/pong with origin check

**Files:**
- Create: `apps/server/src/platform/realtime/{realtime.module.ts,origin-checking-ws.adapter.ts,ping.gateway.ts,allowed-origins.ts}`,
  `test/realtime.api.spec.ts`; Modify: `create-app.ts` (`app.useWebSocketAdapter`)

**Interfaces:**
- Produces: `export function isAllowedOrigin(origin: string | undefined, config: AppConfig): boolean;`
  — `true` for `undefined`, `config.publicOrigin`, `https://localhost`, `capacitor://localhost`; `false` otherwise.
- Messages: parse with `WsEnvelope`; `ping` → `{ v: 1, type: 'pong', id }` (same `id`); invalid JSON or unknown type →
  `warn` log with `err.code: 'VALIDATION_FAILED'`, no reply, connection kept; `maxPayload` 64 KiB (oversize → close 1009).
  Each connection gets `connId` (`newConnectionId()`), present on its log lines.

- [ ] **Step 1: failing tests** (real `listen` on port 0, `ws` client):
  - no `Origin` → `ping {id:'1'}` answered with `pong {id:'1'}`;
  - `Origin: https://edgepong.example.com` (= `publicOrigin`) accepted; `Origin: https://evil.example` → upgrade fails (HTTP 403),
    also when `Host: evil.example`;
  - `not json`, then `{v:1,type:'nope'}` → no crash, a following `ping` is answered;
  - a 1 MB frame → close code 1009.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement (`verifyClient` in the adapter's `create`; manual message handling in the
  gateway's `handleConnection`). **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(server): ws endpoint with origin check and ping/pong`

### Task 12: Web app shell — FSD, i18n, health status page

**Files:**
- Create: `apps/web/{package.json,tsconfig.json,vite.config.ts,vitest.config.ts,index.html,components.json}`,
  `src/main.tsx`, `src/app/{app.tsx,providers.tsx,router.tsx,styles.css}`, `src/pages/home/{index.ts,ui/home-page.tsx,ui/home-page.spec.tsx}`,
  `src/entities/server-health/{index.ts,api/use-server-health.ts}`, `src/shared/api/{index.ts,http-client.ts,http-client.spec.ts}`,
  `src/shared/observability/{index.ts,trace-id.ts}`, `src/shared/config/{index.ts,app-version.ts}`,
  `src/shared/i18n/{index.ts,i18n.ts,en.json}`, `src/shared/ui/index.ts`, `src/shared/lib/utils.ts` (shadcn `cn`)

**Interfaces:**
- Produces:
  ```ts
  export function newTraceId(): string;                                   // 't_' + crypto.randomUUID()
  export class HttpError extends Error { readonly status: number; readonly body: unknown }
  export function httpGet<T>(url: string, schema: z.ZodType<T>): Promise<T>; // sends X-Trace-Id: newTraceId()
  export function useServerHealth(): UseQueryResult<HealthResponse, Error>;   // GET /healthz
  export const APP_VERSION: string;                                       // Vite define from env APP_VERSION, fallback '0.0.0+dev'
  ```
- i18n keys (`en.json`): `home.title` "EdgePong", `home.version` "Version {{version}}", `home.server.checking`
  "Checking server…", `home.server.ok` "Server OK · {{version}}", `home.server.unreachable` "Server unreachable".
- Vite dev server proxies `/api`, `/healthz`, `/readyz`, `/ws` to `http://localhost:3000`. Tailwind v4 via `@tailwindcss/vite`.

- [ ] **Step 1: failing tests**
  - `http-client.spec`: sends `X-Trace-Id` matching `TraceId`; non-2xx → rejects with `HttpError` carrying `status`;
    body failing the schema → rejects (ZodError); `fetch` stubbed with `vi.stubGlobal`.
  - `home-page.spec` (Testing Library, `QueryClient` with `retry: false`): shows "EdgePong" and "Version 0.0.0+dev";
    while pending "Checking server…"; resolved → "Server OK · 1.2.3"; rejected → "Server unreachable".
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS; `pnpm --filter @edgepong/web build lint typecheck` and
  `pnpm depcruise` (FSD rules on the real tree) → exit 0.
- [ ] **Step 5: Commit** `feat(web): fsd app shell with i18n and server status page (PL-3)`

### Task 13: Web — scoreboard entry, PWA and Trusted Types policy

**Files:**
- Create: `apps/web/display.html`, `src/display/{main.ts,display.css}`, `src/shared/security/{index.ts,trusted-types.ts,trusted-types.spec.ts}`,
  `src/app/register-sw.ts`, `public/icons/{icon-192.png,icon-512.png}` (placeholders)
- Modify: `vite.config.ts` (multi-page input `index.html` + `display.html`; `VitePWA({ injectRegister: false, registerType: 'autoUpdate',
  workbox: { navigateFallback: '/index.html', navigateFallbackDenylist: [/^\/api/, /^\/healthz/, /^\/readyz/, /^\/ws/, /^\/display/] } })`)

**Interfaces:**
- Produces:
  ```ts
  export const TRUSTED_TYPES_POLICY_NAME = 'edgepong';
  export const ALLOWED_SCRIPT_URLS: readonly string[];   // ['/sw.js']
  export function toTrustedScriptUrl(url: string): TrustedScriptURL | string; // via the single policy; throws on non-allowlisted URL;
                                                                             // returns the string where Trusted Types are unsupported
  export function registerServiceWorker(): Promise<void>;  // navigator.serviceWorker.register(toTrustedScriptUrl('/sw.js'), { scope: '/' })
  ```
- `display/main.ts`: plain DOM, no React/router/query/i18next; renders "Scoreboard — not connected" with `textContent`.
  Its only import is `./display.css`.

- [ ] **Step 1: failing tests** `trusted-types.spec.ts` — with a fake `window.trustedTypes.createPolicy` capturing the
  policy: name is `edgepong`; `createScriptURL('/sw.js')` returns it; `'/evil.js'`, `'https://evil.example/sw.js'`,
  `'/sw.js?x=1'` throw; `createPolicy` is called once even if `toTrustedScriptUrl` is called twice; without
  `trustedTypes` the plain string is returned.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement; call `registerServiceWorker()` from `main.tsx` only in production builds.
- [ ] **Step 4:** PASS; `pnpm --filter @edgepong/web build` → `dist/` has `index.html`, `display.html`, `sw.js`,
  `manifest.webmanifest`; `grep -c '<script>' dist/*.html` → 0 for both (only `<script type="module" src=…>` tags, no inline
  scripts); `grep -l 'style=' dist/*.html` → nothing; `grep -l react dist/assets/display-*.js` → nothing.
- [ ] **Step 5: Commit** `feat(web): scoreboard entry, PWA service worker behind a trusted types policy (PL-1)`

### Task 14: Docker image and deployment files

**Files:**
- Create: `infra/docker/Dockerfile`, `infra/docker/entrypoint.sh`, `.dockerignore`, `infra/compose.yml`,
  `infra/nginx.conf.example`, `infra/compose.caddy.yml`, `infra/Caddyfile`, `infra/dev/README.md`,
  `infra/dev/mkcert.sh`, `infra/dev/compose.e2e.yml`, `infra/dev/Caddyfile.e2e`

**Interfaces:**
- Produces: image layout `/app/server/dist`, `/app/web` (= web `dist`), `/app/server/drizzle`; build args
  `APP_VERSION`, `APP_COMMIT` (→ env); user `edgepong` 1000:1000; `ENTRYPOINT ["/app/entrypoint.sh"]`, `CMD ["node", "server/dist/main.js"]`;
  `HEALTHCHECK` = `node -e` fetch of `http://127.0.0.1:3000/healthz`.
- `entrypoint.sh` (POSIX sh): if `id -u` = 0 → `mkdir -p "$DATA_DIR"`, `chown -R 1000:1000 "$DATA_DIR"`,
  `exec setpriv --reuid=1000 --regid=1000 --init-groups "$@"`; else if `$DATA_DIR` not writable →
  print `edgepong: DATA_DIR (<path>) is not writable by uid <uid>` and exit 1; else `exec "$@"`.
- `compose.e2e.yml`: `app` (image `${EDGEPONG_IMAGE:-edgepong:e2e}`, `PUBLIC_ORIGIN=https://localhost:8443`,
  `./.e2e-data:/data` — **not** pre-created, so Docker creates it root-owned) + `caddy` (`caddy:2`, port `8443`,
  `Caddyfile.e2e`: `localhost:8443 { tls internal; reverse_proxy app:3000 }`).
- `nginx.conf.example`: `listen 443 ssl`, `ssl_certificate /etc/letsencrypt/live/edgepong.example.com/fullchain.pem`,
  port-80 redirect, `location / { proxy_pass http://127.0.0.1:3000; proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection $connection_upgrade; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_read_timeout 75s; }`.

- [ ] **Step 1:** Write the Dockerfile (stages: `deps` with pnpm store cache mount + build toolchain for `better-sqlite3`,
  `build` → `pnpm turbo run build`, `pnpm deploy --filter @edgepong/server --prod /out`; `runtime` from `node:26-slim`).
- [ ] **Step 2: verify (expected to fail before the entrypoint exists):**
  `docker build -f infra/docker/Dockerfile --build-arg APP_VERSION=0.0.0+local -t edgepong:e2e .` then
  `rm -rf .e2e-data && docker compose -f infra/dev/compose.e2e.yml up -d` and
  `curl -sk https://localhost:8443/readyz` → expect `{"status":"ready",…}`; `curl -sk https://localhost:8443/healthz` shows
  `0.0.0+local`; `docker compose … exec app id -u` of PID 1's child = 1000 (`ps -o uid= -p 1` inside → 1000);
  `ls -ln .e2e-data` owner 1000.
- [ ] **Step 3:** Fix until Step 2 passes; also `docker run --rm --user 1234 -v $(mktemp -d):/data -e PUBLIC_ORIGIN=http://localhost edgepong:e2e`
  → exits 1 with the "not writable" message; `docker run --rm edgepong:e2e` without `PUBLIC_ORIGIN` → exits 1 with
  `PUBLIC_ORIGIN is required`.
- [ ] **Step 4:** `docker compose -f infra/compose.yml config` and `docker compose -f infra/compose.yml -f infra/compose.caddy.yml config`
  → valid; `docker run --rm -v $PWD/infra/nginx.conf.example:/etc/nginx/conf.d/default.conf:ro nginx:stable nginx -t` fails only
  on missing certificate files (syntax OK).
- [ ] **Step 5:** `infra/dev/README.md` + `mkcert.sh`: install the local CA, issue a cert for the LAN IP + `localhost`, run the
  Caddy dev proxy with it; note installing `rootCA.pem` on Android.
- [ ] **Step 6: Commit** `build(infra): docker image, compose with nginx example and caddy profile, dev tls (OP-1, ADR-0010)`

### Task 15: e2e over HTTPS

**Files:**
- Create: `e2e/{package.json,playwright.config.ts,tsconfig.json}`, `e2e/tests/{shell.spec.ts,security-headers.spec.ts,health.spec.ts}`,
  `e2e/scripts/trust-caddy-ca.sh`

**Interfaces:**
- Consumes: `infra/dev/compose.e2e.yml` (Task 14) at `https://localhost:8443`.
- `playwright.config.ts`: `baseURL` from `E2E_BASE_URL` (default `https://localhost:8443`), `ignoreHTTPSErrors: true`,
  `retries: 0`, Chromium only, `reporter` html + list.
- `trust-caddy-ca.sh`: copies `/data/caddy/pki/authorities/local/root.crt` from the caddy container and adds it to the
  NSS DB (`certutil -d sql:$HOME/.pki/nssdb -A -t C,, -n edgepong-e2e`) so the service worker can register.

- [ ] **Step 1: tests**
  - `shell`: `/` shows "EdgePong" and text matching `/Server OK · 0\.0\.0/`; `navigator.serviceWorker.ready` resolves with
    an active worker; collected `securitypolicyviolation` events (via `addInitScript`) and console messages mentioning
    `Content Security Policy` or `Trusted Type` are empty; `/display/table/7` shows "Scoreboard — not connected".
  - `security-headers`: response of `/` has the exact CSP literal from Global Constraints, `strict-transport-security`
    `max-age=31536000`, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`.
  - `health`: `/healthz` 200, `/readyz` 200 with `status: 'ready'`.
- [ ] **Step 2:** against the stack from Task 14 run `pnpm --filter @edgepong/e2e test` → PASS. Then break it on purpose once:
  temporarily change the CSP literal in the test → FAIL with a header diff; revert.
- [ ] **Step 3: Commit** `test(e2e): https shell, security headers and health checks`

### Task 16: CI, Renovate, PR

**Files:**
- Create: `.github/workflows/ci.yml`, `renovate.json`

**Interfaces:**
- Jobs: `check` (all events), `image` (needs `check`; push only on `main` and `v*`), `e2e` (pull requests; builds the
  image locally with Buildx `load: true`). `permissions: contents: read`, plus `packages: write` on `image`.
  `concurrency: ci-${{ github.ref }}` with cancel-in-progress for PRs.
- Version step (shared by `image` and `e2e`): `VERSION=$(node -p "require('./package.json').version")`; on tag
  `APP_VERSION=$VERSION`, else `APP_VERSION=$VERSION+${GITHUB_SHA::7}`; `APP_COMMIT=$GITHUB_SHA`.
- Tags via `docker/metadata-action`: `main`, `sha-<short>`; on `v*`: `{{version}}`, `{{major}}.{{minor}}`, `{{major}}`.

- [ ] **Step 1:** Write `ci.yml`. `check`: checkout, `pnpm/action-setup`, `actions/setup-node` (`node-version-file: .nvmrc`,
  `cache: pnpm`), `pnpm install --frozen-lockfile`, Turborepo cache (`actions/cache` on `.turbo`), `pnpm format:check`,
  `pnpm turbo run lint typecheck`, `echo "vitest seed: $GITHUB_RUN_ID"` and
  `pnpm turbo run test -- --sequence.shuffle --sequence.seed=$GITHUB_RUN_ID`, `pnpm depcruise`, `pnpm turbo run build`.
  `e2e`: build image, `docker compose -f infra/dev/compose.e2e.yml up -d --wait`, `npx playwright install --with-deps chromium`,
  `e2e/scripts/trust-caddy-ca.sh`, run tests, upload `playwright-report` on failure, `docker compose logs` on failure.
- [ ] **Step 2:** `renovate.json`: `config:recommended`, `rangeStrategy: pin`, weekly schedule, groups for `@nestjs/*`, `react*`,
  `vite*`/`vitest*`, `typescript-eslint`, `drizzle*`.
- [ ] **Step 3: Commit** `ci: add github actions pipeline and renovate config`
- [ ] **Step 4:** `git push -u origin feat/monorepo-skeleton`; `gh pr create --base main` (title
  `feat: phase 2 monorepo skeleton`, body links spec + plan and ends with the Claude Code line); `gh pr checks --watch`
  → `check`, `image`, `e2e` green. On red: `superpowers:systematic-debugging`, fix, push, repeat.

### Task 17: Docs and final verification

**Files:**
- Modify: `CLAUDE.md` (Commands), `docs/02-prd.md` (OP-5 variable list), `docs/04-auth.md` §6 (full CSP string),
  `docs/03-architecture.md` (§2 tree: `tools/arch-tests`, `e2e/`, `infra/dev/`; §3: what exists now), `docs/06-engineering-rules.md`
  (§2 rule names, fixture location; §6 CI steps as implemented, APK job → Phase 4), `README.md` (quick start)

- [ ] **Step 1:** Fill `CLAUDE.md` Commands: `nvm use && pnpm install`, `pnpm dev` (server + web), `pnpm test`, `pnpm lint`,
  `pnpm typecheck`, `pnpm depcruise`, `pnpm build`, docker build/run, e2e stack up + `pnpm --filter @edgepong/e2e test`,
  `infra/dev/mkcert.sh`. Root `dev` script: `turbo run dev --parallel` with server `PUBLIC_ORIGIN=http://localhost:5173`.
- [ ] **Step 2:** Run every command listed in Commands on a clean clone (`git clone . /tmp/…`, or `git clean -xfd` in a copy) →
  each exits 0 / works as described.
- [ ] **Step 3:** Update the living docs listed above so they describe what exists.
- [ ] **Step 4: Commit** `docs: commands, final csp and phase 2 state of the living docs`; push; CI green.
- [ ] **Step 5:** `superpowers:requesting-code-review` on the whole branch; fix findings; CI green.
- [ ] **Step 6:** `superpowers:finishing-a-development-branch`: with the user's go-ahead merge the PR; on `main` CI pushes the image;
  make the GHCR package public (`gh api -X PATCH /user/packages/container/edgepong -f visibility=public`; if refused, ask the
  user to flip it in package settings); verify `docker pull ghcr.io/pavelrazuvalau/edgepong:main` while logged out
  (`DOCKER_CONFIG=$(mktemp -d) docker pull …`); offer branch protection for `main` (required check `check`).
