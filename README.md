# EdgePong

A self-hosted app for local table-tennis communities (offices, clubs, groups of friends):
leagues, Elo rating, tournaments (groups + playoffs), live scoring with **Scorer** and **Scoreboard**
modes, and **passwordless** sign-in via per-device cryptographic keys and one-time invite codes.

> **Status:** Phase 1 complete — requirements, stack and architecture. No application code yet.

## Documentation

| Document | Contents |
|---|---|
| [docs/README.md](docs/README.md) | Index and decision summary |
| [docs/01-stack.md](docs/01-stack.md) | Stack comparison matrices and final choices |
| [docs/02-prd.md](docs/02-prd.md) | Requirements: MVP and future phases |
| [docs/03-architecture.md](docs/03-architecture.md) | Modular architecture, directory layout, data flows |
| [docs/04-auth.md](docs/04-auth.md) | Passwordless auth: protocol, flows, threat model |
| [docs/05-live-scoring.md](docs/05-live-scoring.md) | Live scoring, offline queue, WebSocket protocol |
| [docs/06-engineering-rules.md](docs/06-engineering-rules.md) | Code rules, limits, testing, CI |
| [docs/07-observability.md](docs/07-observability.md) | Structured logs, correlation, redaction, diagnostics |
| [docs/adr/](docs/adr/) | Architecture Decision Records |
| [docs/specs/](docs/specs/) · [docs/plans/](docs/plans/) | Per-feature design specs and implementation plans |

## Stack (short)

- **Monorepo:** pnpm workspaces + Turborepo, TypeScript strict
- **Server:** NestJS (Fastify adapter) · Zod (`nestjs-zod`) · Drizzle ORM · SQLite (WAL) · WebSocket (`ws`)
- **Client:** React + Vite · PWA · Capacitor (Android, iOS later) · TanStack Query · Tailwind + shadcn/ui
- **Shared packages:** `@edgepong/domain` (scoring rules, Elo, tournament formats), `@edgepong/contracts` (API and WS Zod schemas)
- **Deployment:** a single Docker image behind your reverse proxy (nginx example, optional Caddy profile for automatic HTTPS), all data in one volume

## License

[MIT](LICENSE)
