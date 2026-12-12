# 05. Live scoring: scorer, scoreboard, offline

## 1. Scoring rules (`@edgepong/domain/scoring`)

```ts
interface MatchRules {
  gamesToWin: 1 | 2 | 3 | 4;        // Bo1 / Bo3 / Bo5 / Bo7
  pointsPerGame: 11 | 21;
  winBy: 2;
  servesPerTurn: 2 | 5;             // 11 → 2, 21 → 5
  deuceServesPerTurn: 1;            // at 10:10 (20:20) serve alternates every point
  swapEndsInDecider: boolean;       // change ends at 5 points in the deciding game
}
```

Match state is a **pure fold over events**: `foldMatch(rules, events)` first resolves every
`event.undone` over the whole log (undo normalization), then folds the remaining events in order from the
empty state with one handler per event type; the first rejected event stops the fold (its `atIndex` is the
index in the log). The same function runs on the scorer (instant feedback, offline) and on the server
(authoritative check).

| Event | Payload | Note |
|---|---|---|
| `match.started` | `firstServer: 'A' \| 'B'`, `sides: { left: Side }` | `left` = the side at the left end |
| `point.won` | `side: 'A' \| 'B'`, `reason?: PointReason` except `penalty` | end of game/match is computed, not sent; `reason` defaults to `rally`; `penalty` is rejected (`POINT_REASON_INVALID`): penalty points are derived from cards (§1.1) |
| `let.called` | `reason?: 'net-serve' \| 'disturbance' \| 'other'` | rally replayed: no score or serve change; a let rally is a rally (Law 2.5), so it counts for the time-out gate and is the preceding rally that `expedite.started {ballInPlay: false}` takes the next server from (Law 2.15.3) |
| `timeout.taken` | `side: 'A' \| 'B' \| 'both'` | 1 per player per match (ITTF); a second one is rejected (`TIMEOUT_ALREADY_TAKEN`); `both` needs both unused; only between rallies after the start of a game: at least one rally (`point.won` or `let.called`) must have been played in the current game, so not right after `match.started`, between games, or in a game opened at 0:1 by a carried-over penalty point: `TIMEOUT_NOT_ALLOWED` |
| `card.issued` | `side`, `card: 'yellow' \| 'yellow-red' \| 'red'`, `note?` | see §1.1 for penalty points |
| `expedite.started` | `ballInPlay: boolean` | expedite system from now to the end of the match; `ballInPlay` = the ball was in play when the time limit was reached (§1.1) |
| `server.corrected` | `server: 'A' \| 'B'` | fixes a wrong serving order; score stays as played (ITTF) |
| `sides.swapped` | — | manual change of ends (if not playing by the rule) |
| `event.undone` | — | undoes the last undoable event (point, let, timeout, card, …), including across a game boundary, the final point of a match and `match.abandoned` |
| `match.abandoned` | `reason: 'retired' \| 'walkover' \| 'disqualified' \| 'other'`, `winner?` | not Elo-rated; tournament points per TR-10. `winner` is required except for `other` (`WINNER_REQUIRED`); accepted in play and while suspended by a red card; `walkover` also before `match.started`, other reasons before it are `MATCH_NOT_STARTED`; after the match ended `MATCH_FINISHED`. `retired`/`disqualified` keep the completed games plus the game in play if a point was scored; `other` has no outcome. Undoable (resumes play) |
| `result.corrected` | `outcome: MatchOutcome`, `reason` | organizer correction; any outcome kind (`played` with games, `retired`/`disqualified`, `walkover`), validated like an after-the-fact result (`RESULT_INVALID`, details `{game, problem}`); needs a started match or a walkover; sets status `finished`; afterwards only another `result.corrected` is accepted (`MATCH_FINISHED`; undo → `UNDO_AFTER_CORRECTION`); kept in the log for audit |

`PointReason`: `rally` · `service-fault` · `obstruction` · `double-bounce` · `volley` · `penalty` ·
`expedite-13-returns` · `other`. Reasons do not change the score logic; they make the log readable and
feed future statistics. `penalty` is reserved: penalty points are derived from `card.issued` and are not
labelled in the state or the log, and a `point.won` carrying it is rejected.

Derived (computed) facts: current server, game score, games won, `gamePoint` / `matchPoint`,
timeouts and cards per player, expedite mode, `isFinished`, winner. Test vectors:
`packages/domain/src/scoring/__vectors__/*.json` (event sequence → expected state) — the main
guarantee of correctness.

### 1.1 Referee rules applied by the fold (ITTF baseline)

- **Cards.** First offence: `yellow` (warning, no points). After a warning: `yellow-red` — the fold
  awards the penalty itself: 1 point to the opponent the first time, 2 points the second time; further
  misbehaviour is referred to the referee (a third `yellow-red`, a second `yellow` or a `yellow-red`
  without a warning is `CARD_SEQUENCE_INVALID`). Penalty points are **derived** from the stored
  `card.issued`, not stored as separate events — so undoing the card also removes its penalty. They are
  awarded one at a time (ITTF Handbook for Match Officials (HMO), 18th ed. 2026, 17.3.2): if one ends the game the rest opens the next game, if one ends the
  match the rest is ignored; a card issued between games applies to the next game. A penalty point is not a rally: it
  never sets the last rally's server (it matters for the expedite server below) and does not change the derived service order (HMO 17.3.2). `red` =
  suspension: the state keeps `suspendedBy` and every event except `match.abandoned` and `event.undone` is
  rejected with `MATCH_SUSPENDED`; the referee either ends the match with
  `match.abandoned {reason: 'disqualified', winner}` or resumes play by undoing the red card. Cards to coaches or advisers (Reg 3.5.2.7) are not modelled: only player cards are recorded.
- **Timeouts.** One per player per match, only between rallies after the start of a game (HMO 13.1.1): a rally, i.e. a scored point or a let, must have been played in the current game (penalty points are not rallies); no score change. The scorer does not time the time-out yet: a 1-minute countdown is a Phase 6 follow-up (02 §7).
- **Expedite.** Started by hand from the scorer (the scorer has no game clock yet: suggesting it when a game is
  unfinished after 10 minutes is a Phase 6 follow-up, 02 §7); not introduced once 18 points in total have been scored in the game (Law 2.15.2; for
  legacy 21-point games the project's own extension 2 × (21 − 2) = 38), else `EXPEDITE_NOT_ALLOWED`; starting it twice is rejected too. The next server
  (Law 2.15.3, HMO 15.2.1) is the server of the interrupted rally when `ballInPlay` is true (the scorer
  also logs `let.called` for that rally), else the receiver of the preceding rally in the game — a scored
  point (`point.won`) or a let (`let.called`, a let is a rally, Law 2.5); penalty points are not rallies —
  or the game's first server by match order if no rally was played yet in it (HMO 15.1.3). Whether the
  ball was in play is never inferred from a preceding `let.called`: only `ballInPlay` decides. A later
  `server.corrected` does not rewrite who
  served that rally. From then on the serve alternates every point, and every later game starts with the
  server due by the match sequence (HMO 15.1.3). The scorer shows a return counter; 13 successful
  returns by the receiver give the receiver the point (`reason: 'expedite-13-returns'`, accepted only
  with expedite on and for the receiver, else `POINT_REASON_INVALID`). It stays on until the end of the
  match.
- **Wrong server.** `server.corrected` sets the correct server from the next point; points already played stand.

**Sides and serve (before `match.started`, Law 2.13.1–2.13.2).** The players set the ends ("Swap sides") and the
first server by hand (tap a half), or use the random toss: a fair 50/50 lot from an injected random source
(`drawToss`) whose ball lands at one end; the player standing there wins the lot and chooses **Serve**, **Receive**
or **End**. After Serve or Receive the opponent chooses the end (with "Swap sides"); after End the winner sets the
end and the opponent chooses Serve or Receive, and Start stays disabled until they do. The toss may be repeated,
and a tap on a half overrides it by hand, until Start; Start sends `match.started {firstServer, sides.left}` either
way.

**Scorer UI:** the main screen keeps the big `+1` halves, Undo, Referee and Edit (casual play). Each half shows the player's name on one line (at most 12 characters, the same size on both halves) and the points; the games won sit in one chip on the net (left number = left player), not shown in a one-game match. Referee actions sit
in the Referee bottom sheet over the table: per-player time-out, next card and Red, Let, Server is…, Swap ends,
Expedite, and Retired/walkover, so a casual match never needs them and an officiated match logs everything.
**Swap ends** sends `sides.swapped` (Law 2.14.2: players who did not change ends, or changed wrongly), so the
`+1` halves name the right players again; it is undoable and disabled while a red card suspends play. **Retired /
walkover…** offers Walkover only while the match is unplayed (Reg 3.7.5.1): no point, game, card, time-out or
expedite in the folded state, and no let the scoring session stored and did not undo (a let is a rally, Law 2.5,
but leaves no trace in the folded state, so the session tracks it from its own log). A let stored before the
session opened is folded into its opening state and not seen, so a reopened session still offers Walkover after a
let-only start (audit D13). Afterwards the reasons are Retired, Disqualified and Other. While a red card suspends
play it opens with Disqualified and the opponent of the carded player as winner (Reg 3.5.2.8), still editable.
There are **no point-reason buttons**: the ITTF scoresheet records only points, time-outs and cards, so
`point.won` from the scorer UI carries the default reason; the one exception is the expedite return counter, which awards the receiver's point
with `expedite-13-returns`. The scoreboard shows timeouts,
cards and expedite status; the match history lists every logged event.

## 2. Scorer lease — one scorer per match

- Creating the match and acquiring the first lease need the server (one round-trip); any league member
  may take the first lease. After that the scorer works fully offline.
- A scorer acquires a lease: `match.lease.acquire` → `{leaseId, epoch}`.
- Events are accepted only with the current `leaseId` and `epoch`.
- Takeover ("Keep score here") is allowed for match participants and organizers: `epoch + 1`;
  the old scorer receives `lease.revoked` and switches to view mode.
- A lease never expires on a timer (an offline scorer must be able to flush its events later),
  but it can be taken over.

## 3. Offline queue (outbox)

```
"+1" tapped
  → event {eventId: uuidv7, matchId, leaseId, epoch, seq: lastLocalSeq+1, type, payload, clientTs}
  → applyEvent locally (UI updates instantly)
  → written to the IndexedDB outbox (before sending)
  → sent if the WS is connected
```

The server handles an event as follows:

| Condition | Response |
|---|---|
| `eventId` already accepted | `ack` (idempotency — retries are safe) |
| `seq == lastSeq + 1`, lease current, event valid under the rules | persist, `ack {seq}`, broadcast to subscribers |
| `seq > lastSeq + 1` (gap) | `nack {code: SEQ_GAP, lastSeq}` → the client resends from `lastSeq + 1` |
| lease outdated | `nack {code: LEASE_REVOKED}` → the queue is frozen, never silently dropped (see below) |
| event invalid (match finished, etc.) | `nack {code: INVALID_EVENT}` → the client resyncs state from the server |

When the connection returns, the outbox is sent as a batch in `seq` order; entries are deleted after `ack`.
Scorer indicator: "● online" / "◐ 3 events pending" / "○ offline".

**Takeover conflict.** If the lease was taken over while this scorer still had unsent events, it shows
both states ("your score 9:7 — server 8:7"). The person explicitly chooses: **discard** the local events,
or **hand them over** — they are sent as a `match.suggestion`, stored in `match_suggestions` and
delivered to the current scorer as `match.suggestion.received` (also included in the match `snapshot`
as `pendingSuggestions`, so an offline scorer sees it after reconnecting). The current scorer applies
them (as new events under the current lease) or dismisses them. If the match has already finished, the
suggestion goes to the league organizers as a correction hint. Every choice is recorded in the audit log.

## 4. WebSocket protocol (`packages/contracts/src/realtime`)

Envelope: `{ v: 1, type: string, id?: string, traceId?: string, ... }`; `id` correlates requests and
responses; `traceId` links the message to the client action in logs ([07-observability.md](07-observability.md)).

**Client → server**

| type | Purpose |
|---|---|
| `auth` | `{session}` or `{displayToken}` — the first message after connecting |
| `subscribe` / `unsubscribe` | `{channel}` |
| `match.lease.acquire` | `{matchId, takeover?: boolean}` |
| `match.events.append` | `{matchId, events: ScoreEvent[]}` |
| `match.suggestion` | `{matchId, events: ScoreEvent[]}` — handover after a takeover conflict |
| `ping` | heartbeat every 20 s |

**Server → client**

| type | Purpose |
|---|---|
| `auth.ok` / `auth.error` | |
| `snapshot` | full channel state on subscribe and after reconnect |
| `match.event` | a newly accepted event + `seq` |
| `match.ack` / `match.nack` | response to `append` |
| `lease.granted` / `lease.revoked` | |
| `match.suggestion.received` | handed-over events for the current scorer |
| `match.voided` | the tournament voided this match; the scorer stops |
| `league.live` | the league's list of ongoing matches changed |
| `table.current` | a different match started on the table (scoreboard switches) |
| `pong` | |

**Channels**

| Channel | Who may subscribe | Contents |
|---|---|---|
| `match:{id}` | league members, display token of the league/table/tournament | match events and snapshots |
| `table:{id}` | display token of the table/league | the table's current match |
| `league:{id}:live` | league members, league display token | list of ongoing matches |
| `tournament:{id}` | league members, tournament display token | group and bracket updates |
| `user:{id}` | the user only | new inbox notifications (NT-1); the inbox itself is stored and fetched over REST |

Reconnect: exponential backoff (0.5 → 10 s, with jitter); after `auth.ok` all channels are re-subscribed;
the server replies with a `snapshot`, so missed events are not needed.

## 5. Live match data flow

```mermaid
sequenceDiagram
  participant P as Scorer
  participant S as Server (matches)
  participant B as EventBus
  participant D as Scoreboard
  participant R as rating / tournaments
  D->>S: subscribe table:7
  S-->>D: snapshot
  P->>P: +1 A → applyEvent, outbox
  P->>S: match.events.append [seq 42]
  S->>S: lease ✓, seq ✓, applyEvent ✓ → INSERT match_events
  S-->>P: match.ack {seq 42}
  S->>D: match.event {seq 42}
  Note over S: … last point of the match
  S->>B: MatchFinished (after commit)
  B->>R: Elo recompute, bracket advance
  R->>D: tournament:{id} update
```

## 6. Scoreboard

- A separate `display.html` entry: a minimal WS client + `widgets/scoreboard`, no router, forms or
  crypto — loads fast on weak Smart TVs.
- URL: `/display/table/{tableId}#t={displayToken}` or `/display/match/{id}#t=…`. The token sits in the
  URL fragment, which browsers never send to the server, so it stays out of proxy and app logs; the page
  sends it in the first WS message (`auth {displayToken}`). The token can be re-shown and revoked.
- "Full screen" button, Wake Lock to keep the screen on, high-contrast dark theme,
  font size scales with window width (`clamp()`).
- If the connection drops, a "no connection" badge appears and the last known score stays on screen.
