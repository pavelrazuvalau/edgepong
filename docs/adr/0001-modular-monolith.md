# ADR-0001: Modular monolith with hexagonal modules

- **Status:** Accepted · 2026-11-28

## Context

Small load (~100 users), self-hosted, one developer working with AI. Requirement: extend the system
without rewrites and without "god" files.

## Decision

One process and one deployment. The code is split into modules along bounded contexts: `identity`,
`leagues`, `matches`, `rating`, `tournaments`, `notifications`, `audit`. Inside a module the layers are
`domain ← application ← infrastructure/interface`. Modules communicate through a public facade
(`index.ts`) or `EventBus` domain events. Boundaries are enforced by dependency-cruiser in CI.

## Consequences

- ➕ Simple deployment and debugging, transactions without distributed-system problems.
- ➕ New features are new modules/plugins; coupling is controlled automatically.
- ➖ More files and boilerplate than a "flat" CRUD app.
- ➖ In-process events are published after commit and are not guaranteed to be delivered if the process
  crashes; mitigated by idempotent handlers and recompute commands (outbox if ever needed).

## Alternatives considered

- **Microservices** — overkill for the load and for self-hosting.
- **Layered monolith** (controllers/services/repositories for the whole app) — boundaries blur over time
  and produce huge services.
