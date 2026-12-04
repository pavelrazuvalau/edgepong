# ADR-0011: Permanent local (serverless) mode and a shared application core

- **Status:** Accepted · 2026-11-30 (decided by the owner; recorded after Phase 3 merged)
- **Relates to:** [ADR-0001](0001-modular-monolith.md) (server modules stay), [ADR-0004](0004-react-pwa-capacitor.md)
  (the client now also runs without a server), [ADR-0009](0009-two-level-access.md) (online only), [ADR-0006](0006-realtime-event-sourced-match.md) (the match event log
  is the same in both modes), [ADR-0008](0008-elo-as-projection.md) (rating projection now also runs on the client).
  None of them is superseded: this ADR adds a mode, it does not change their decisions for the online mode.

## Context

The owner wants to try the app and the rating on web and Android without running a server or inviting anyone.
`packages/domain` (Phase 3) already holds the rules — scoring, Elo, tournament formats — as pure TypeScript, so the
rules are shareable. What is not shared yet are the use cases: create a league, record a match, recompute the rating,
run a tournament. `01-stack` assumed only ~5% of the logic would be shared (the offline scorer and contracts); a
client that runs leagues, matches, rating and tournaments on its own changes that.

Options considered:

- **A — local mode as a client-only reimplementation** of the use cases: fastest to a pilot, but two copies of
  every use case (client and server) that drift.
- **B — a framework-free shared application core package** (use cases + repository ports), with storage adapters
  per environment. Chosen.
- **C — no local mode; run a server for the pilot:** contradicts the owner's goal.

## Decision

- **Local mode is a permanent product feature**, not a demo: the PWA and the Android APK work fully offline with the
  same leagues, players, matches, live scorer, rating and tournaments as the online mode, on one device, storing data
  on the device. What needs other people's devices or a server is not part of it: invites, sharing, notifications,
  disputes, public pages and separate TV scoreboards. Online mode with the server stays as planned.
- **A shared application core** — a new framework-free package (working name `packages/app-core`) — holds the use
  cases and the repository ports. It depends on `@edgepong/domain` and `@edgepong/contracts` only: no `@nestjs/*`,
  no `drizzle-orm`, no React, no browser APIs.
- **Adapters per environment:** in-memory (tests), IndexedDB (local mode on the client); later the server runs the
  same core over Drizzle/SQLite.
- **The data model stays migratable to a server:** UUIDv7 ids and the same model in both modes. Moving local data to
  a server is not required for the pilot (v1.x); export/import to a file is (see below).
- Local mode has a single device owner: no identity, invites or access model on the device
  ([ADR-0009](0009-two-level-access.md) applies to the online mode only).
- In local mode the client's fold of the match event log is authoritative: there is no server to validate it
  ([ADR-0006](0006-realtime-event-sourced-match.md) describes the online mode).

## Consequences

- ➕ The pilot needs no server; the owner can use the app and the rating immediately.
- ➕ One implementation of every use case, tested once, run in both modes.
- ➕ The server phases become thinner: modules wrap the core with HTTP/WS, auth and persistence.
- ➖ The rating now runs on the client too: Elo must be deterministic across JS engines (the `10 **` float in the
  expected score) — to be answered in the app-core spec.
- ➖ A new package boundary to enforce (depcruise rules) and a client storage layer with its own schema migrations.
- ➖ The roadmap changes: app core, design and the local client come before identity and the server
  ([02-prd §7](../02-prd.md#7-implementation-roadmap)).

## Delivery and data safety (decided by the owner, 2026-12-04)

- **Phones: the APK.** It carries the app itself, so local mode needs nothing else.
- **Web: a minimal local Node.js HTTP server** that serves the built client on `localhost` — a secure context, so the
  service worker, IndexedDB and WebCrypto work without TLS. Node.js only, no other runtimes or hosting targets: people
  running EdgePong from the code already have it. The same server is what Playwright drives for local-mode e2e and for
  checking the client in a browser during development. It is not a public hosting option.
- **Export/import to a file is part of the local pilot** (not v1.x): all local data — players, leagues, matches with
  their state and event logs, tournaments — goes to one versioned file and comes back from it. Moving local data to a
  server stays in v1.x.

## Follow-ups

- The app-core phase spec defines the package layout, the ports and the adapter tests; `03-architecture` and
  `01-stack` are updated in the same commits as the package itself.
