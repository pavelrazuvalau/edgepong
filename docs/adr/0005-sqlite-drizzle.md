# ADR-0005: SQLite (WAL) + Drizzle behind repository ports

- **Status:** Accepted · 2026-11-28

## Context

~100 users, peak writes ~1–10 transactions/s. What matters most is self-hosting convenience:
one container, simple backups. Criteria for moving to PostgreSQL: [01-stack.md](../01-stack.md) §4.

## Decision

SQLite in WAL mode (`better-sqlite3`); schema and migrations via Drizzle ORM / drizzle-kit; migrations
run on startup after an automatic backup. Modules access data only through repository interfaces;
each module owns its tables.

## Consequences

- ➕ Zero configuration: the DB is one file in `/data`, backup is a file copy (`VACUUM INTO` / Litestream).
- ➕ ~1000× performance headroom over the expected load.
- ➖ A single app instance (several processes cannot write to one DB).
- ➖ Adding a PostgreSQL adapter would mean testing two SQL dialects.

## Revisit triggers

Multi-instance/HA is needed, BI tools need network access to the DB, or sustained hundreds of writes per second.
