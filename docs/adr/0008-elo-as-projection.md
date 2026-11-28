# ADR-0008: Per-league Elo as a projection of match history

- **Status:** Accepted · 2026-11-28

## Context

Leagues are isolated. Results are sometimes entered incorrectly and corrected later. Seasons and other
formulas (Glicko-2, TrueSkill) will be needed in the future.

## Decision

- Rating is computed separately for each league, singles only in the MVP.
- `rating` is a projection module: it subscribes to `MatchFinished` / `MatchCorrected` / `MatchDeleted`
  and deterministically recomputes from the earliest affected match (ordered by `playedAt, id`),
  writing `rating_entries` (before/after/Δ/K).
- The formula is a `RatingCalculator` strategy from `@edgepong/domain/rating`; MVP is Elo
  (start 1500; K = 40 for the first 10 matches, then 20; parameters set in league settings).
- Friendly matches and `match.abandoned` are not rated.

## Consequences

- ➕ Correcting or deleting a past match doesn't corrupt the rating; everything can be recomputed with one command.
- ➕ Seasons and new formulas are new projection configurations, with no migration of historical data.
- ➖ Correcting an old match recomputes all later ones (< 1 s for 10,000 matches).
