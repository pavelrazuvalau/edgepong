# 02. PRD — product requirements

## 1. Vision

A private self-hosted service that replaces the paper sheet and the spreadsheet in office/club table
tennis: who played whom, who is stronger, who advances from the group — all visible in real time on a TV.
Zero sign-in friction: no passwords, no email — an invite code and a key on the device.
Published as open source under the MIT license, for anyone to self-host.

### 1.1 Goals

1. **Casual matches and a rating inside one's own groups** — office colleagues, a training group,
   friends — each group with its own Elo, kept with almost no effort.
2. **Showcase tournaments** — anyone can run a tournament with a group stage and a main bracket,
   with live scores on table scoreboards and a public tournament page for spectators.
3. **Fast, safe onboarding** — a person joins with a one-time code and a display name; no real
   logins or passwords are ever asked for, and nothing usable for sign-in is stored on the server.
4. **Easy self-hosting** — one `docker compose up`, one data folder; HTTPS through the operator's own reverse proxy or the bundled Caddy profile.
5. **Works without a server** — the same app on web and Android runs fully on one device (local mode), so
   anyone can start keeping matches and a rating before, or instead of, hosting a server ([ADR-0011](adr/0011-local-mode-and-shared-app-core.md)).

### 1.2 Non-goals and anti-goals

**Not in scope** (no plans): payments, memberships or fees; club management (bookings, coaching,
training plans); chat or social feeds; federation between instances or a public cloud service;
official ITTF/federation ratings, licenses or anti-doping; video analysis; doubles in MVP
(planned for v1.x).

**Anti-goals** (actively avoided): collecting email addresses or phone numbers, requiring real names;
any password; tracking, analytics or ads; third-party sign-in (Google/Apple) as a requirement;
features that need the admin for everyday use by a group.

### 1.3 Key user journeys

These journeys define what "the MVP works" means; each becomes a Playwright e2e scenario.

| ID | Journey | Steps |
|---|---|---|
| J1 | **Inviting a person** (main way) | Admin creates a personal one-time invite (optionally granting the private "Office" league) → sends the QR/link → the colleague scans it, types a nickname and lands in the league |
| J1b | **Inviting a group** (option) | Admin creates a group invite with its own settings (30 uses, 3 days, grants the "Office" league) → shows the QR at a meeting → everyone joins → the admin sees who joined through it and can revoke it |
| J2 | **Lunch-break match** | Player opens the league → "New match" → picks opponent and Bo3 → keeps score on the phone at the table → match ends → both see the Elo change |
| J3 | **Result after the fact** | Player enters "3:1, 11-7 9-11 11-5 11-8" → result counts at once → opponent is notified and can flag a dispute |
| J4 | **Showcase tournament day** | Organizer creates a tournament, registers 12 players, seeds by Elo → 3 groups → top 2 advance to an 8-player bracket with byes → matches are scored live on 2 tables → spectators follow the public page and table scoreboards → winner and standings are final |
| J5 | **Spectator TV at a table** | Organizer copies the "Table 1" scoreboard link → opens it on a TV → it switches automatically to each new match on that table |
| J6 | **New phone / lost phone** | User adds a phone from a signed-in laptop via a 10-min code; or restores from the recovery file; or, with nothing left, gets a recovery invite from the admin — history and rating are kept |
| J7 | **Bad Wi-Fi** | The scorer loses connection mid-game → keeps scoring → on reconnect all points reach the scoreboard, none lost |
| J8 | **Two groups, one person** | A user plays in the private "Office" league and the private "Training" league with separate ratings, and in an open league the admin created for everyone on the server |
| J9 | **Pilot without a server** | Owner installs the APK, or starts the local Node.js server and opens the web app → chooses local mode → creates a league and adds players → records matches after the fact and scores one live → sees the leaderboard and Elo changes → closes and reopens the app: everything is still there → exports the data to a file and imports it back — with no network at any point |

## 2. Roles

| Role | Scope | Capabilities |
|---|---|---|
| **Admin** | instance | issue instance invites (single-use or group, optionally granting league memberships), instance settings (who may create leagues), manage users, their devices and any league, backups |
| **League owner** | league | the user who created the league: settings, visibility, roles, deleting the league |
| **Organizer** | league | invite and remove members, matches, tournaments, result corrections, tables, scoreboard links |
| **Player** | league | own matches (create, keep score, enter result), tournament registration |
| **Spectator** | anonymous | view scoreboard / tournament bracket via a public link with a token (read-only) |

## 2.1 Access model

Access has **two levels** ([ADR-0009](adr/0009-two-level-access.md)):

1. **Instance (account).** Only the admin lets people in, with a one-time code/QR or a group invite
   (limited uses, short TTL, revocable). An invite may also grant membership in one or more leagues,
   including private ones. Onboarding is minimal: code → display name (a nickname is fine) → ready.
   A new account belongs to no league unless its invite granted some.
2. **League.** A league is a group of people who play each other and want a shared rating — office
   colleagues, a training group, a group of friends. Any user may create a league (instance setting:
   *everyone* or *admin only*) and becomes its owner. Owners/organizers can invite **existing users only**;
   league invitations and links never create accounts.
   - **Private** league: hidden; joined by a personal in-app invitation, via an admin invite that grants it,
     or via a share link — which for a private league only files a **join request** the owner/organizer approves.
   - **Open** league: listed in the instance-wide league catalog; joined instantly or by request (owner's choice).
   - Share links: TTL ≤ 7 days, optional max uses, revocable; stored hashed and shown once.
   - Matches and ratings exist only inside leagues; there is no special system league and no cross-league
     "global rating". To unite everyone on the server, an admin (or anyone) simply creates an open league.
   - **Deleting a league** in MVP means **archiving**: hidden from the catalog, read-only, history kept;
     an admin can restore it. Invite grants pointing to an archived league are skipped. Hard purge is v1.x.

That is the whole model: **one account per person** on the server, bound to that person's **player**, and in each
league a **membership with one role** (owner, organizer or player). A player does not need an account
([ADR-0012](adr/0012-players-separate-from-accounts.md)): owners and organizers add **offline players** for people who
will not install the app, and bind them to an account later with history kept (LG-9, LG-10). Every member can play
and be picked as an opponent. The leaderboard lists members who have played at least one rated match, so a
non-playing organizer simply does not appear.

## 3. Glossary

- **League** — an isolated space: its own members, rating, tournaments, tables.
- **Player** — a person who plays: display name, color/initials. Bound to at most one account; a player without one
  is an **offline player**. Matches, ratings and memberships belong to players.
- **Member** — a player's membership in a league, with one role (owner / organizer / player).
- **Match** — a singles encounter under given rules (`MatchRules`), made of games.
- **Scorer** — the mode for keeping score at the table (phone/tablet).
- **Scoreboard** — the mode for displaying the score (TV, monitor, spectator's browser).
- **Table** — a physical table of the league; each table has a permanent scoreboard link.
- **Device key** — a non-extractable key pair bound to one device/browser.
- **Recovery key** — a separate key in an encrypted file that allows adding a new device.

## 4. MVP (v1.0)

Priorities: **M** — must, **S** — should (in MVP, but cut first if time runs short).

### 4.1 Authentication and devices (`identity`)

| ID | Requirement | P |
|---|---|---|
| AUTH-1 | First start: the server prints a one-time admin invite to the log; CLI `edgepong admin:invite` exists (also the last-resort recovery for a locked-out admin) | M |
| AUTH-1a | An admin grants/revokes the admin role to other users; the last remaining admin cannot be demoted or blocked | M |
| AUTH-1b | Every user can change their display name (and color/initials) at any time | M |
| AUTH-2 | Registration with an instance invite (typed, link, QR): only a display name is asked; a non-extractable key is created silently | M |
| AUTH-2a | Admin issues personal single-use invites (the main way) and, as an option, group invites with their own settings (max uses, TTL ≤ 3 days, revocable) and a list of who joined through each; either kind may grant memberships in chosen leagues | M |
| AUTH-3 | Sign-in without user interaction: signing a server challenge with the device key → session | M |
| AUTH-4 | Adding one's own device: a code from a signed-in device (10-min TTL) or from the admin | M |
| AUTH-5 | List of own devices (name, last sign-in), rename, revoke | M |
| AUTH-6 | Export a recovery file (encrypted with a passphrase, Argon2id + AES-GCM), import on a new device; offered after onboarding as a non-blocking reminder | M |
| AUTH-7 | Admin: revoke a user's devices, block a user, issue a recovery invite | M |
| AUTH-8 | Recovery key rotation (the old file stops working) | S |
| AUTH-9 | Security event log (registration, sign-in from a new device, revocation, recovery) | S |

Details: [04-auth.md](04-auth.md).

### 4.2 Leagues, members, tables (`leagues`)

| ID | Requirement | P |
|---|---|---|
| LG-1 | Any user creates a league and becomes owner (instance setting: everyone / admin only); settings: default match rules, Elo parameters | M |
| LG-2 | Invite existing users into a league: pick by name → in-app invitation → accept/decline; or a share link that works only for signed-in users | M |
| LG-3 | Manage member roles (owner / organizer / player) | M |
| LG-4 | Members list: display name, color/initials, role; leave a league; organizers remove members (their match history stays) | M |
| LG-6 | League tables: name; permanent "Table N scoreboard" link | S |
| LG-7 | Public display tokens (per league/table/tournament), re-showable, revocable | M |
| LG-8 | League visibility: private (hidden, invitation only) or open (catalog; join instantly or by request) | M |
| LG-9 | **Offline players:** the owner/organizer adds a player without an account to the league (display name, color/initials), edits them, records and scores their matches; their rating and history work as for any member ([ADR-0012](adr/0012-players-separate-from-accounts.md)) | M |
| LG-10 | **Binding an offline player:** a personal instance invite issued for an offline player makes the person who registers with it that player — matches, ratings and memberships kept; merging two players that both have history is v1.x | M |

### 4.3 Matches and rating (`matches`, `rating`)

| ID | Requirement | P |
|---|---|---|
| MT-1 | Quick singles match: choose players, rules (Bo1/3/5/7, 11/21 points), first server | M |
| MT-2 | Enter a result after the fact (game scores), validated against the rules | M |
| MT-3 | Rated or friendly match (friendly does not affect Elo) | M |
| MT-4 | Organizer corrects/deletes a result, with audit and Elo recomputation (tournament matches: see TR-11) | M |
| MT-5 | League and player match history, filters | M |
| MT-6 | A result entered after the fact counts immediately; the opponent is notified and can flag it as disputed for organizers | S |
| MT-7 | **Result confirmation for offline players:** a result (entered after the fact or finished in the scorer) of a match with an offline player (LG-9) is saved only when the person entering it ticks "the opponent agreed to this result"; who confirmed and when is stored with the match and shown in its history. Applies in both modes — in local mode every player is offline, so the device owner ticks it. Players with accounts are not asked: they can flag a dispute after the match (MT-6); requiring the opponent's own confirmation is an optional league setting in v1.x ([ADR-0012](adr/0012-players-separate-from-accounts.md)) | M |
| NT-1 | In-app notification inbox: league invitations and join requests, results entered against you and disputes, handed-over scorer events, security alerts (new device, recovery key changed). Stored on the server so nothing is missed while offline, pushed live over the `user:{id}` channel, unread badge | M |
| RT-1 | Per-league Elo, singles only; starting rating and K-factor are configurable (provisional K for the first N matches) | M |
| RT-2 | Rating is a projection of history: deterministic recomputation when past matches change | M |
| RT-3 | Leaderboard, rating change per match (±Δ), player rating chart | M / S (chart) |

Defaults: start at 1500, K = 40 for the first 10 matches, then K = 20.
Formula: `E = 1 / (1 + 10^((Rb − Ra)/400))`, `R' = R + K·(S − E)`.
Ratings are integers, and so that every engine computes the same history (RT-2), `E` is not evaluated with
floating-point powers at runtime: it is read from a committed table of `E × 10^9` (integers, rounded half away
from zero) for rating differences 0…2000, the lower-rated side taking `10^9 − E`. A difference beyond ±2000 is
clamped to ±2000. The change `K·(S − E)` is computed on those integers and rounded half away from zero.

### 4.4 Tournaments (`tournaments`)

| ID | Requirement | P |
|---|---|---|
| TR-1 | Create a tournament in a league: name, dates, rated or not, match rules per stage | M |
| TR-2 | Registration: the organizer adds players / players sign up themselves before a deadline | M |
| TR-3 | Seeding: by Elo, manual (drag & drop), random | M |
| TR-4 | Group stage: number/size of groups, snake seeding, round robin (Berger tables) | M |
| TR-5 | Group standings per ITTF rules: match points (2/1) → head-to-head → games → points | M |
| TR-6 | Top-N advance from groups → single-elimination playoff; players from the same group are separated | M |
| TR-7 | Byes for an incomplete bracket, optional 3rd-place match | M |
| TR-8 | Schedule: "next matches" list, assign to a table, start a tournament match in the scorer | S |
| TR-9 | Public tournament page via display token, updated live: matches in progress with their current score and table (tap → that match's scoreboard), upcoming matches, group standings, bracket. No video or streaming overlay (v2) | M |
| TR-10 | Walkover and retirement per ITTF: winner gets 2 match points; loser 0 for a walkover, retirement or disqualification (ITTF Reg 3.7.5.1: 1 point only for a loss in a played match); remaining games are awarded to the winner; neither is Elo-rated | M |
| TR-11 | Tournament state is recomputed from results. Tournament matches are corrected through the tournament (not directly). A correction that changes who qualifies/advances while dependent matches have started is blocked until the organizer confirms; the server lists the fixtures that will be voided. A voided match keeps its history with status `voided` (not rated, not counted); if it is live, its scorer is stopped | M |
| TR-12 | Automatic event disqualification per ITTF Reg 3.5.2.9 / 3.5.2.11: an entry that loses two matches of a tournament by disqualification is out of the event from the end of the second one — its remaining fixtures are walkovers, its played results stand, its place is forfeited and nobody moves up | M |

A tournament format is a plugin (`TournamentFormat`): new formats are added without changing the core.

### 4.5 Live: scorer and scoreboard (`matches` live, `realtime`)

| ID | Requirement | P |
|---|---|---|
| LV-1 | Scorer: large "+1" buttons for each side, undo last point, serve indicator | M |
| LV-2 | Rules automation: serve changes, deuce, end of game/match, changing ends | M |
| LV-3 | Offline scorer: creating a match and acquiring the scorer lease need one round-trip; afterwards scoring works fully offline, events are queued locally and sent when the connection returns | M |
| LV-4 | One active scorer per match (scorer lease; any league member may take the first lease), explicit takeover by a participant/organizer; after a takeover the old scorer's unsent events are kept and shown as a conflict — a person explicitly discards them or hands them to the new scorer | M |
| LV-5 | Screen stays on while scoring (Wake Lock), haptic feedback | S |
| LV-6 | Scoreboard: names, game score, games won, server, game history; dark theme, large type | M |
| LV-7 | Table scoreboard switches automatically to the table's current match | S |
| LV-8 | Scorer → scoreboard latency: < 300 ms on LAN, < 1 s over the internet (when connected) | M |
| LV-9 | Referee events per ITTF, logged in the match event log: let, point reasons (service fault, obstruction, …), timeouts, yellow / yellow-red / red cards with automatic penalty points, expedite system, server correction; behind a "Referee" panel so casual scoring stays one-tap | M |

Details: [05-live-scoring.md](05-live-scoring.md).

### 4.6 Platform and operations

| ID | Requirement | P |
|---|---|---|
| PL-1 | Web (installable PWA), responsive layout: phone / tablet / TV | M |
| PL-2 | One universal Android APK via Capacitor (GitHub Releases / F-Droid style, no Play Store); the server address comes from the invite QR/link; several servers can be added; without a server it runs in local mode (LM-1) | M |
| PL-3 | i18n infrastructure; MVP ships English only | M |
| OP-1 | Deployment: `docker compose up -d`, a single `/data` volume; the app speaks HTTP behind any reverse proxy, TLS is the operator's concern; shipped examples: nginx config and an optional Caddy profile with automatic HTTPS ([ADR-0010](adr/0010-tls-at-operator-proxy.md)) | M |
| OP-2 | Database migrations run automatically on startup | M |
| OP-3 | Daily SQLite backup to `/data/backups` with rotation; manual backup from the admin UI | M |
| OP-4 | `/healthz` (liveness) and `/readyz` (DB, migrations, disk space) | M |
| OP-6 | **Observability:** structured JSON logs that let someone without access to the running code or the server diagnose a problem — every line has level, time, app version, module, operation and correlation IDs; every error carries a catalog error code and its cause chain; no secrets or personal data in logs (rules: [07-observability.md](07-observability.md)) | M |
| OP-7 | Client error reporting: Web/APK errors (incl. offline-queue conflicts) are sent to the server and logged with the same correlation IDs | M |
| OP-8 | `edgepong diag` CLI: a redacted diagnostic bundle (version, config without secrets, migration state, DB stats, recent warnings/errors) a self-hoster can attach to a bug report | S |
| OP-9 | Prometheus-compatible `/metrics` (requests, errors by code, WS connections, outbox lag, backup age), off by default | S |
| OP-5 | Configuration via env, validated at startup: `PUBLIC_ORIGIN` (required; bare origin, HTTPS unless localhost), `TRUST_PROXY` (comma-separated IPs/CIDRs, default none), `DATA_DIR` (default `/data` in the image), `PORT` (default 3000), `LOG_LEVEL` (default `info`), `APP_VERSION` and `APP_COMMIT` (set at image build, shown by `/healthz`) | M |

### 4.7 Local mode (`packages/app-core`, client storage)

The decision and its consequences: [ADR-0011](adr/0011-local-mode-and-shared-app-core.md).

| ID | Requirement | P |
|---|---|---|
| LM-1 | **Local mode:** the PWA and the APK work with no server and no network — leagues, players, matches (after the fact and live-scored), Elo, tournaments — with data stored on the device (IndexedDB); one device owner, no identity, invites or access model | M |
| LM-2 | **One application core for both modes:** use cases and repository ports live in a framework-free shared package used by the client (local mode) and later by the server, so the rules and use cases behave the same in both modes | M |
| LM-3 | **Migratable data model:** UUIDv7 ids and the same model as the server, so local data can be exported and imported (LM-5) and later moved to a server (v1.x); client storage has versioned schema migrations, so app updates keep local data | M |
| LM-4 | **Local data safety:** the app asks the browser for persistent storage (`navigator.storage.persist()`) and says plainly, when refused, that the data may be cleared by the browser; it always shows that local data lives only on this device (lost with the app data, an uninstall or the phone) | M |
| LM-5 | **Local export/import:** all local data (players, leagues, matches with their state and event logs, rating, tournaments) is exported to one versioned file and imported back from it, validated on import | M |
| LM-6 | **Web local mode via Node.js:** a minimal local HTTP server (Node.js only) serves the built client on `localhost`; it is also the target for local-mode Playwright e2e. Phones use the APK | M |
| LM-7 | **Local scoreboard window:** in local mode the scoreboard page can be opened in another window or tab of the same browser on the same device (e.g. a laptop with a TV as a second screen) and follows the match being scored; phones need the server (Phase 9) | S |

## 5. Non-functional requirements

| Category | Requirement |
|---|---|
| Scale | designed for ~100 users; verified with ~500 users and ~50 concurrent WS connections per instance without degradation |
| Performance | API p95 < 150 ms; recomputing a league's Elo from 10,000 matches < 1 s |
| Reliability | no point from the scorer is ever lost (idempotent queue); RPO ≤ 24 h (backups) |
| Observability | any failure reported by a user can be traced from logs alone (OP-6, OP-7): from the client action through HTTP/WS to the domain decision, by correlation ID |
| Security | nothing that grants sign-in or write access is stored in plain form (display tokens are a deliberate read-only exception); private keys never leave the device; see the threat model in 04-auth |
| Compatibility | last 2 major versions of Chrome/Edge/Firefox/Safari; Android WebView 137+ |
| Maintainability | small, single-purpose files (size limits are warnings, module boundaries are enforced), rules in [06-engineering-rules.md](06-engineering-rules.md) |
| Testing | domain (`packages/domain`) and application core (`packages/app-core`) ≥ 90% coverage; critical flows covered by e2e |

## 6. Future phases

### v1.x — "deepening"

- Doubles matches and doubles rating.
- Tournament formats: double elimination, Swiss system, consolation bracket.
- Seasons: rating period, soft reset, season archive.
- Optional league setting "results need the opponent's confirmation" (off by default; without it the MVP dispute flag, MT-6, stays the safeguard), plus a dispute resolution workflow.
- Statistics: head-to-head, streaks, win rate per opponent.
- Web Push: "your match is on table 2", "you've been called in the tournament".
- WebAuthn / passkeys as an additional authenticator type.
- Hardware-backed key storage on Android (Keystore via a Capacitor plugin).
- Scoring from a Bluetooth clicker / volume buttons.
- Data export/import (JSON/CSV) on the server, and moving local-mode data to a server (LM-3).
- Request to the admin to invite an outside person into the instance; optionally let users issue instance invites.
- Merging two players that both have history (e.g. an offline player and an account that has already played).
- More UI languages

### v2 — "expansion"

- Alternative ratings: Glicko-2, TrueSkill (via `RatingCalculator`).
- Streaming overlay (OBS browser source), spoken score announcements on the scoreboard.
- Public tournament pages outside the league, embeds.
- API tokens and webhooks for integrations (Slack/Telegram bots).
- PostgreSQL adapter and Redis pub/sub for multi-instance.
- iOS build on the App Store (macOS CI runner).
- Achievements/badges.

## 7. Implementation roadmap

Each phase from 2 onward goes through its own spec (`docs/specs/`) and plan (`docs/plans/`).

| Phase | Scope | Outcome | Release |
|---|---|---|---|
| 1 | Requirements, stack, architecture (this set) | docs/ | — |
| 2 | Monorepo skeleton: packages, linters, depcruise, CI, Docker, empty modules | green CI, `docker compose up` | — |
| 3 | `packages/domain`: scoring rules, Elo, tournament formats + test vectors | ≥ 90% coverage | — |
| 4 | Application core (`packages/app-core`): use cases, repository ports, in-memory and IndexedDB adapters ([ADR-0011](adr/0011-local-mode-and-shared-app-core.md)). **4a (done):** players, leagues, matches (after the fact and live events), rating projection, in-memory and IndexedDB stores (LM-2, LM-3 migrations, LM-1 without tournaments). **4b (done):** tournaments, export/import (LM-1 tournaments, LM-3 export and IndexedDB schema v2, LM-5) | the local parts of J2, J3 and J8 (record and score matches, Elo, separate ratings per league), J4 (a seeded group → knockout tournament with a correction and a withdrawal) and J9's export → import pass as core-level tests on the in-memory and the IndexedDB store, no UI; ≥ 90% coverage | — |
| 5 | Design: research, design system, key flows, clickable mock-ups, a thin prototype on the real stack ([spec](specs/2026-12-10-design-system-design.md), [ADR-0013](adr/0013-client-ui-native-overlays-and-motion.md)) | design spec | — |
| 6 | Local client: PWA + Android APK over the app core (LM-1…LM-6); scorer clocks deferred from Phase 5: the time-out 1-minute countdown and the expedite suggestion after 10 minutes of a game (05 §1.1) | local mode end-to-end | **local pilot** (J9) |
| 7 | `identity`: invites, keys, sessions, devices, recovery | sign-in works on Web and APK | — |
| 8 | Server `leagues`, `matches` (after-the-fact), `rating`, `notifications` over the same app core; online mode in the client | leagues, leaderboard online | **v0.1** — online dogfooding starts (J1–J3, J6, J8) |
| 9 | Live: scorer, scoreboard, WS, offline queue | live match end-to-end | **v0.2** (+ J5, J7) |
| 10 | `tournaments`: groups → playoffs, public page | tournament end-to-end | **v0.3** (+ J4) |
| 11 | Android polish, backups, hardening, self-hosting docs, final security audit | release | **v1.0** |

Phases 4 and 5 do not depend on each other; the core goes first so the design builds on what local mode can do.

Every release from the local pilot on is a real, upgradeable install: data migrates forward between versions — on the device (LM-3) and, from v0.1, on the server.

### 7.1 Definition of done for v1.0

- Every **M** ("must") requirement is implemented — v1.0 does not ship without them.
  Every **S** ("should") requirement is either implemented or moved to §6 v1.x by an explicit,
  recorded decision — never silently dropped.
- Journeys J1–J8 pass as Playwright e2e tests against the released Docker image (J2, J7 also on the APK
  manually); J9 passes as a Playwright e2e test against the local Node.js server (LM-6) with the network emulated offline, and on the APK manually. A journey step that relies on an **S** requirement moved to v1.x is adjusted in the same decision.
- A fresh VPS goes from nothing to a working instance by following the self-hosting guide in ≤ 15 minutes.
- Dogfooding: one real group keeps its rating for 4 weeks and runs one tournament with no manual database edits.
- Final security audit (security-guidance plugin + manual review of `identity`) has no open high-severity findings.
- CI is green: lint, typecheck, depcruise, unit/integration tests, domain coverage ≥ 90%.
