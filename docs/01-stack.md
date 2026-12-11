# 01. Technology stack

Scores are 1–5; totals are weighted sums. Weights come from the requirements: self-hosted, Web first,
Android now and iOS later without a Mac, strict modularity, a solo developer working with AI,
the author's background is frontend (Angular, TypeScript) with no Go experience. Server resources are
not critical; ease of deployment is.

## 1. Backend language

Final weights include team experience (30%): AI-generated code still has to be reviewed and debugged.

| Criterion (weight) | TS / Node | Go | .NET | Python | Kotlin/JVM |
|---|---|---|---|---|---|
| Team experience (30%) | **5** | 1 | 1 | 2 | 1 |
| Self-hosting convenience: image, startup (5%) | 4 | 5 | 4 | 3 | 2 |
| Long-term dependency stability (10%) | 3 | 5 | 4 | 3 | 5 |
| Enforced modularity (10%) | 3 | 5 | 5 | 2 | 5 |
| Real-time / WebSocket (10%) | 5 | 5 | 5 | 3 | 4 |
| Ecosystem: ORM, migrations, Ed25519, validation (10%) | 5 | 4 | 5 | 5 | 4 |
| Contracts and code shared with the client (15%) | **5** | 3 | 3 | 3 | 3 |
| Self-hosted OSS contributor pool (10%) | 5 | 5 | 3 | 5 | 3 |
| **Total** | **≈4.5** | ≈3.9* | ≈3.6 | ≈3.2 | ≈3.4 |

\* Without the experience criterion Go leads (≈4.7); with it, it does not.

**On shared code.** Only ~5% of the logic is genuinely shared: scoring rules (needed by the offline
scorer and by the server for validation) and API contracts. Contracts can be covered by code generation
in any language; scoring rules by shared test vectors. So shared code is a bonus, not a deciding factor.
In a TS monorepo it comes for free: `@edgepong/domain` is used by both server and client.
**Update (2026-11-30, [ADR-0011](adr/0011-local-mode-and-shared-app-core.md)):** the permanent local mode moves the
use cases into a shared application core as well, so far more than ~5% is now shared; this only strengthens the
TypeScript choice above. That core is `@edgepong/app-core` (framework-free use cases and ports over `domain` and
`contracts`), with its IndexedDB store in `@edgepong/storage-indexeddb` ([03 §2.1](03-architecture.md#21-application-core-packagesapp-core)).

**Decision:** TypeScript full-stack. Its weaknesses are mitigated by engineering: pinned versions +
Renovate, `dependency-cruiser` in CI, only boring, mature libraries. Vulnerabilities: GitHub Dependabot
alerts are on and feed Renovate, which opens `security`-labelled fix PRs outside its schedule; Dependabot's
own update PRs stay off so `renovate.json` constraints apply to every update. Renovate merges its own
minor, patch, pin and digest updates once the required checks pass (GitHub auto-merge), and its weekly
lock-file maintenance too, whatever transitive versions it moves; majors, 0.x bumps, GitHub Actions and
security PRs wait for review. Renovate's security PRs
fix direct dependencies only; its weekly lock-file maintenance lifts transitive ones within their parents'
ranges. A vulnerable transitive one that cannot wait is lifted the same way by hand
(`pnpm update --recursive --depth Infinity <name>`), or else forced by an `overrides` entry in
`pnpm-workspace.yaml` that names the advisory and when to drop it; Renovate leaves these overrides alone
(it would rewrite them without the lockfile), so they are lifted and dropped by hand. An advisory fixed
only in a new major, in a tool that runs at build or dev time and never ships, may be accepted instead:
today esbuild 0.18 (drizzle-kit), minimatch 9/10 (`@swc/cli`, workbox-build) and glob 11 (workbox-build).

## 2. Backend framework

| Criterion (weight) | Fastify + Zod | NestJS (Fastify adapter) | Hono |
|---|---|---|---|
| End-to-end typing with React (20%) | 5 | 4 (with `nestjs-zod`) | 5 |
| Modularity and conventions (20%) | 4 | **5** | 3 |
| WebSocket (15%) | 4 | 4 (`@nestjs/platform-ws`) | 3 |
| Domain isolated from framework (10%) | 5 | 4 (with depcruise rules) | 5 |
| Maturity / LTS (15%) | 5 | 5 | 4 |
| Transparency, "little magic" (10%) | 4 | 2 | 5 |
| Consistency of AI-generated code (10%) | 4 | **5** | 4 |
| Career value of the experience (extra) | 3 | **5** | 3 |
| **Total (without extra criterion)** | ≈4.5 | ≈4.2 | ≈4.1 |

**Decision:** NestJS. The gap is small, while Nest's module system maps naturally onto bounded
contexts, keeps generated code consistent and provides in-demand experience. Constraints that remove
Nest's downsides:

- HTTP engine is Fastify (`@nestjs/platform-fastify`).
- Validation and types are Zod only (`nestjs-zod`), no class-validator — a single source of types shared with the client.
- WebSocket is `@nestjs/platform-ws` (`ws`), not socket.io — simpler protocol, lighter client.
- Nest decorators are allowed only in `interface/`, `infrastructure/` and `*.module.ts`;
  `domain/` and `application/` are plain TS (enforced by dependency-cruiser).

## 3. Client

| Criterion (weight) | React PWA + Capacitor | Svelte PWA + Capacitor | Angular + Capacitor | Expo (RN) | Flutter |
|---|---|---|---|---|---|
| Web quality: TV, spectators, bundle size (25%) | 4 | 5 | 4 | 2 | 2 |
| Android now (15%) | 4 | 4 | 4 | 5 | 5 |
| iOS without a Mac (15%) | 5 | 5 | 5 | 4 | 3 |
| Single WebCrypto implementation (15%) | 5 | 5 | 5 | 2 | 3 |
| Offline scorer: SW + IndexedDB (10%) | 5 | 5 | 5 | 3 | 3 |
| Ecosystem and AI assistance (10%) | 5 | 3 | 4 | 4 | 4 |
| Hiring / contributors (10%) | 5 | 3 | 4 | 4 | 4 |
| **Total** | **≈4.6** | ≈4.4 | ≈4.4 | ≈3.3 | ≈3.3 |

**Key fact:** a PWA on iOS installs to the Home Screen without a Mac or an Apple Developer account
(offline, IndexedDB, WebCrypto Ed25519 since Safari 17, Web Push since iOS 16.4). A native iOS build via
Capacitor is only needed for the App Store and is built on a macOS CI runner (the $99/year Apple account
is required with any stack).

**Decision:** React + Vite + TypeScript, PWA from day one, Capacitor for the Android APK.
The scoreboard is built as a separate lightweight Vite entry (`display.html`) for weak Smart TVs.

### 3.1 UI kit and styling

| Criterion (weight) | Tailwind + shadcn/ui (Radix) | Mantine | MUI | Chakra UI |
|---|---|---|---|---|
| Strict CSP (no runtime CSS-in-JS, no `<style>` injection) (25%) | 4 | 4 | 2 | 2 |
| Custom look: scorer, TV scoreboard, brackets (20%) | **5** (code lives in the repo) | 3 | 2 | 3 |
| Bundle size / weak TVs (15%) | 5 | 3 | 2 | 3 |
| Accessibility primitives (15%) | 5 (Radix) | 4 | 5 | 4 |
| AI generation quality, ecosystem (15%) | **5** | 3 | 4 | 3 |
| Ready-made components out of the box (10%) | 3 | **5** | **5** | 4 |
| **Total** | **≈4.6** | ≈3.6 | ≈2.9 | ≈3.0 |

The most widely used React combination today; components are copied into `shared/ui`, so there is no
library lock-in or version upgrade treadmill. **Caveat resolved by [ADR-0013](adr/0013-client-ui-native-overlays-and-motion.md):**
Radix scroll-lock injects a `<style>` element, which `style-src 'self'` blocks, so overlays (dialogs, sheets, popovers)
use the native `<dialog>` and the Popover API, and a Radix primitive is used only where it injects no `<style>`.
The CSP stays strict (no nonce, no `'unsafe-inline'`).

**Styles are plain CSS plus Tailwind 4 utilities; no Sass, Less or Stylus** (Tailwind 4 is not built for
preprocessors). Tokens live in `@theme`; component CSS beyond utilities uses native nesting, `@layer` and container queries.

## 4. Database

Load: ~100 users, thousands of matches, a handful of simultaneous live matches → ~1–10 writes/s at peak.
SQLite in WAL mode on an SSD handles thousands of write transactions per second — ~1000× headroom.

**When to move to PostgreSQL** (any of these):

- you need **multiple app instances** (horizontal scaling / HA) — the main real reason;
- **sustained hundreds of writes/s** contending for the same rows;
- other services or BI tools need **network access** to the database;
- you need RLS, logical replication, heavy JSONB analytics, advanced full-text search.

For 100 (or even 10,000) users — SQLite. Self-hosting convenience: the DB is one file in a volume,
backup is a file copy, no second container and no PostgreSQL major-version upgrades.

**Decision:** SQLite (WAL) + Drizzle ORM; access only through repository ports, a PostgreSQL adapter is in the backlog.

## 5. Real-time transport

| | WebSocket | SSE + POST |
|---|---|---|
| Bidirectional (scorer sends events, receives acks) | ✅ | ❌ needs a separate POST |
| Latency, ordering, delivery acknowledgment | ✅ one channel | ⚠️ two channels, races |
| Simplicity for the scoreboard (read-only) | ✅ | ✅ |
| Reverse proxy (nginx/Caddy) | ✅ with upgrade headers | ✅ |

**Decision:** WebSocket for all live scenarios; the scoreboard subscribes read-only.
Pub/sub is in-memory behind an `EventBus` port; a Redis adapter only if multiple instances appear.

## 6. Final technology list

| Layer | Choice | Note |
|---|---|---|
| Runtime | Node.js 26 | pinned in `.nvmrc` and the Dockerfile, `engines` is the supported range; pnpm pinned by `packageManager` and installed standalone (corepack is not bundled with Node 26), Renovate bumps `packageManager` and the Dockerfile's pnpm together. pnpm refuses releases younger than a day (its default `minimumReleaseAge`) and Renovate waits as long (`minimumReleaseAgePackageManagerSync`, an experimental Renovate flag, passes the age to pnpm); a security fix younger than that needs a `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml`. The day applies to every datasource: an update whose registry reports no release timestamp (GHCR, Quay) is held until a `packageRules` entry sets `minimumReleaseAgeBehaviour: timestamp-optional` for it |
| Monorepo | pnpm workspaces + Turborepo | task cache, `turbo run lint test build` |
| Language | TypeScript 6.0 `strict` | `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; held at 6.0.x because `typescript-eslint` peers `<6.1` |
| Server | NestJS 11 + `@nestjs/platform-fastify` | `@fastify/static` 10 (the major `platform-fastify` 11 peers); `nestjs-zod` peers `^10 \|\| ^11` |
| Validation/contracts | Zod + `nestjs-zod` | OpenAPI generated from Zod |
| WebSocket | `@nestjs/platform-ws` (`ws`) | own typed protocol |
| ORM/migrations | Drizzle ORM + drizzle-kit, `better-sqlite3` | migrations on startup |
| Logging | `nestjs-pino` | JSON logs |
| Rate limiting | `@nestjs/throttler` | for `/api/auth/*` and invites |
| Crypto (server) | `node:crypto` (Ed25519, ECDSA P-256, SHA-256) | no third-party libraries |
| Client | React 19 + Vite 8 | versions as installed in `apps/web/package.json` |
| Routing | React Router (SPA mode) | |
| Server state | TanStack Query | |
| Local state | Zustand | UI and scorer state only |
| Forms | react-hook-form + Zod | schemas from `@edgepong/contracts` |
| UI | Tailwind CSS 4 + shadcn/ui style components (Radix as needed) | components live in the repo; overlays on native `<dialog>`/Popover ([ADR-0013](adr/0013-client-ui-native-overlays-and-motion.md)); plain CSS, no preprocessor |
| Animation | Motion 15 (`motion`) | React client only; the display page uses the Web Animations API; `AnimatePresence mode="popLayout"` is forbidden (ADR-0013) |
| Fonts | `@fontsource/fira-sans` (400, 600), `@fontsource/fira-sans-condensed` (600, 700, 800) | self-hosted, latin + cyrillic subsets, no CDN |
| PWA | `vite-plugin-pwa` (Workbox) | |
| IndexedDB | `idb` | keys, offline outbox; the app core's store (`storage-indexeddb`) uses the raw API, tested on `fake-indexeddb` |
| Recovery file KDF | Argon2id via `hash-wasm` | AES-GCM via WebCrypto |
| Native shells | Capacitor | Android now, iOS later |
| i18n | i18next | English only in MVP |
| QR codes | `qrcode` (generate); `BarcodeDetector` with a `zxing` fallback on Web, Capacitor ML Kit barcode plugin on Android (scan) | invites, add-device |
| Testing | Vitest (everywhere), Testing Library, Playwright 1.65 (e2e and the component catalog, snapshots in the pinned container), axe-core | Nest + Vitest via SWC |
| Quality | ESLint (flat) + typescript-eslint, Prettier, dependency-cruiser | |
| Deployment | Docker (single image) behind the operator's proxy; nginx example, optional Caddy profile | `infra/`, [ADR-0010](adr/0010-tls-at-operator-proxy.md) |
| Dev TLS | `mkcert` (LAN devices), Caddy `tls internal` (e2e) | localhost needs none |
| CI | GitHub Actions | lint/test/build, image, e2e; APK from Phase 6 |
