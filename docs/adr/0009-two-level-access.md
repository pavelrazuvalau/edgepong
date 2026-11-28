# ADR-0009: Two-level access — instance invites by the admin, leagues in-app

- **Status:** Accepted · 2026-11-28

## Context

One instance serves several unrelated groups (office colleagues, a training group, friends). People
should start using the app straight from a code with only a name to type, the admin should control
who enters the instance, and groups should manage their own leagues without the admin. A single
"invite into a league that also creates an account" mixed both concerns and forced one code per person.

## Decision

- **Instance level:** only the admin issues account invites — single-use or group (`max_uses`,
  TTL ≤ 3 days, revocable). An invite may grant memberships in one or more leagues, private ones included.
  Onboarding asks only for a display name.
- **League level:** any user may create a league (instance setting: everyone / admin only).
  Owners and organizers invite **existing users only** (in-app invitation or a share link for
  signed-in users; for a private league the link only files a join request). League invitations never
  create accounts.
- **Visibility:** private leagues are hidden and invitation-only; open leagues are listed in a catalog
  and joined instantly or by request.
- **No global rating and no system league:** matches and ratings exist only inside leagues; an open
  league created by an admin (or anyone) unites everyone who wants to join.

## Consequences

- ➕ A leaked league link exposes nothing to outsiders: only admitted users can use it.
- ➕ The admin onboards a whole office with one group QR; groups self-organize afterwards.
- ➕ Rating isolation between leagues is preserved; uniting groups needs no special case.
- ➖ Registration with league grants spans two modules in one transaction (allowed via the ambient
  `UnitOfWork`, see 03-architecture §3.2).
- ➖ An outsider can only be brought in through the admin (a "request an invite" flow is post-MVP).

## Alternatives considered

League invites that create accounts (mixes trust levels, needs an approval queue), a global rating over
all matches (mixes incomparable groups and leaks private-league matches), admin-only league creation
(the admin becomes a bottleneck).
