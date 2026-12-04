# ADR-0012: A player is separate from an account

- **Status:** Accepted · 2026-12-04 (decided by the owner in the Phase 4a brainstorm)
- **Relates to:** [ADR-0009](0009-two-level-access.md) (accounts and league access stay as decided),
  [ADR-0011](0011-local-mode-and-shared-app-core.md) (local mode has players but no accounts),
  [ADR-0008](0008-elo-as-projection.md) (ratings are kept per league × player).
  None of them is superseded; this ADR changes the PRD statement "one account per person; players without an
  account are a v1.x feature" ([02-prd §2.1](../02-prd.md#21-access-model)).

## Context

The PRD tied every player to an account: to play, a person had to be invited to the instance and sign in on a device.
Real groups do not work that way. Many people at the table will not install anything or confirm anything, yet they
play, their matches count for the rating and they want to see the results. Local mode (ADR-0011) has no accounts at
all, yet it has players and must stay migratable to a server (LM-3).

Options considered:

- **A — keep player = account; guests in v1.x:** the MVP cannot record matches of people without the app, and local
  mode needs its own player model that the server does not have.
- **B — a player is its own entity; an account is optionally bound to one player.** Chosen.
- **C — a "guest" flag on accounts:** an account without a device, invite or session is an account in name only; it
  mixes identity with participation and complicates the security model of `identity`.

## Decision

- **Player** is a first-class entity: a person who plays (display name, color/initials). Memberships, matches,
  ratings and tournament entries reference a `PlayerId`, never an account.
- **An account is bound to at most one player, and a player to at most one account.** In online mode every account
  gets its player at registration. A player with no account is an **offline player**: owners and organizers add and
  manage them, record and score their matches; their rating and history behave like anyone else's.
- **Binding keeps history:** an offline player is bound to an account through a personal invite issued for that
  player — the person registers and becomes that player, with all matches and ratings kept. Merging two players that
  both have history is not part of the MVP.
- **Local mode** has players only, no accounts. The device owner is one of them (marked as "me" on the device).
  Moving local data to a server (v1.x) imports the players as offline players; binding them uses the same invite.
- **Spectators install nothing:** results stay readable through public links (LG-7, TR-9); this ADR adds no access
  for offline players themselves.
- Online, players are owned by a `players` module; `identity` stores the account → player binding. Its tables and
  policies are specified with the identity and server phases.

## Consequences

- ➕ A group can start with one person running the app; the others join later without losing history.
- ➕ Local → server migration and offline players online are the same mechanism.
- ➕ The app core (ADR-0011) needs no account concept: identity stays a server concern.
- ➖ Who may edit an offline player online (owner/organizer of which league, when the player is in several) must be
  specified in the server phases.
- ➖ An offline player cannot dispute a result (MT-6) or be notified (NT-1) until bound. Mitigation (MT-7): a result
  of a match with an offline player is saved only after the person entering or finishing it ticks "the opponent agreed
  to this result" — in both modes, since in local mode every player is an offline player and the device owner ticks
  it. Who confirmed and when is kept with the match. Players with accounts keep the dispute flag after the match
  (MT-6); a league setting that requires the opponent's own confirmation stays an optional v1.x feature.
