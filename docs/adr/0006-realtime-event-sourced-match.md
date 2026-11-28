# ADR-0006: WebSocket and the match as an event log with an offline queue

- **Status:** Accepted · 2026-11-28

## Context

The scorer must respond instantly and keep working on poor connectivity at the table; the scoreboard
must update in real time (< 300 ms on LAN, < 1 s over the internet). No point may ever be lost.

## Decision

- A live match is stored as an ordered event log (`match_events`); state is a pure fold over events
  using a function from `@edgepong/domain/scoring`, on both client and server.
- The scorer writes events to an IndexedDB outbox and flushes them over WebSocket; each event has an
  `eventId` (idempotency) and `seq` (ordering); the server replies `ack`/`nack`.
- **The server validates every queued event before accepting it** — idempotency (`eventId`), ordering
  (`seq` has no gaps), the current lease/`epoch`, and the rules (by applying the same fold to the stored
  log). The client fold only gives instant feedback; the server's result is authoritative, and an
  invalid event is answered with `nack` and a code instead of being stored.
- One active scorer per match — a scorer lease with an `epoch`; takeover is explicit.
- Transport is WebSocket (`ws`) with an own typed protocol from `@edgepong/contracts`;
  pub/sub is in-memory behind an `EventBus` port.

Protocol: [05-live-scoring.md](../05-live-scoring.md).

## Consequences

- ➕ Offline use and retries are safe; full rally history (future statistics for free).
- ➕ Undoing a point is just an event, no mutation.
- ➖ The fold must be deterministic and identical on client and server
  (guaranteed by the shared package and test vectors).
- ➖ Two scorers on one match are impossible by design (intentional).

## Alternatives considered

SSE + POST (two channels, races), online-only (scorer is useless when the connection drops),
full offline-first with CRDTs (overkill, rating conflicts).
