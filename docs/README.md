# EdgePong documentation

## Document types

| Type | Where | Lifecycle |
|---|---|---|
| **Living docs** | `docs/01-…07-*.md` | Describe the system *as it is*. Updated in the same change that alters behavior, contracts or architecture. |
| **ADRs** | `docs/adr/NNNN-*.md` | Record *why* a decision was made. Immutable once accepted; a revised decision is a new ADR marked `Supersedes ADR-NNNN`. |
| **Specs** | `docs/specs/YYYY-MM-DD-<topic>-design.md` | Design of one feature/sub-project, produced by brainstorming. Snapshot — not edited after its plan is executed. |
| **Plans** | `docs/plans/YYYY-MM-DD-<feature>.md` | Step-by-step implementation plan for one spec. Snapshot. |
| **Design records** | `docs/design/` | Kept mock-ups (standalone HTML + self-hosted fonts) approved in the Phase 5 brainstorm, with an index. Snapshot: not edited later. |
| **References** | `docs/references/<source>/` | Pointers to external authoritative documents (official link, verified edition, hash — not the documents themselves) and checklists derived from them, e.g. the ITTF audit checklist. |

Reading order: **PRD → stack → architecture → auth → live scoring → engineering rules → observability**.

## Phase 1 decision summary

| Area | Decision | ADR |
|---|---|---|
| Availability | Internet, own domain, HTTPS required | [0007](adr/0007-device-key-auth.md) |
| TLS | Terminated by the operator's reverse proxy (nginx example, optional Caddy profile); app on plain HTTP, `PUBLIC_ORIGIN` required; mkcert for LAN dev | [0010](adr/0010-tls-at-operator-proxy.md) |
| Architecture | Modular monolith, hexagonal modules, events between modules | [0001](adr/0001-modular-monolith.md) |
| Language | TypeScript full-stack, pnpm monorepo | [0002](adr/0002-typescript-monorepo.md) |
| Server | NestJS + Fastify adapter + nestjs-zod | [0003](adr/0003-nestjs-backend.md) |
| Client | React + Vite PWA + Capacitor | [0004](adr/0004-react-pwa-capacitor.md) |
| Database | SQLite (WAL) + Drizzle behind repository ports | [0005](adr/0005-sqlite-drizzle.md) |
| Real-time | WebSocket; match = event log; offline queue on the scorer | [0006](adr/0006-realtime-event-sourced-match.md) |
| Auth | Per-device key (Ed25519, non-extractable), opaque sessions, recovery key in a file | [0007](adr/0007-device-key-auth.md) |
| Rating | Per-league Elo, singles, projection of match history | [0008](adr/0008-elo-as-projection.md) |
| Roles | Instance admin + league roles (owner / organizer / player), anonymous scoreboard | [02-prd](02-prd.md) |
| Access | Admin-only instance invites (single/group, may grant leagues); leagues created by users, open or private; ratings only inside leagues | [0009](adr/0009-two-level-access.md) |
| MVP tournaments | Groups (round robin) → single elimination; formats as plugins; state recomputed from results | [02-prd](02-prd.md) |
| UI language | English only in MVP; i18n infrastructure from day one | [02-prd](02-prd.md) |
| Elo defaults | Start 1500, K = 40 for the first 10 matches, then 20 | [0008](adr/0008-elo-as-projection.md) |
| Results entered after the fact | Count immediately; opponent notified and can flag a dispute | [02-prd](02-prd.md) |

## Later decisions

| Area | Decision | ADR |
|---|---|---|
| Local mode | Permanent serverless mode on web and Android: leagues, matches, live scoring, rating and tournaments on one device; use cases in a shared, framework-free application core; IndexedDB on the device, export/import to a file; APK on phones, a local Node.js server for the web; the same core on the server later | [0011](adr/0011-local-mode-and-shared-app-core.md) |
| Client UI | Overlays on native `<dialog>`/Popover (CSP stays strict); Motion in the React client only, WAAPI in the display; `popLayout` forbidden; plain CSS + Tailwind | [0013](adr/0013-client-ui-native-overlays-and-motion.md) |
