import type { LeaderboardView, MatchView } from '@edgepong/contracts';
import type { MatchId, PlayerId } from '@edgepong/domain';
import { eloCalculator, type RatedMatch } from '@edgepong/domain/rating';
import { isRatable } from '@edgepong/domain/scoring';
import type { AppCore } from '../composition.js';
import type { Ctx } from '../shared/ctx.js';
import { must } from './journey-harness.js';

/** A leaderboard row reduced to what the rating decides. */
export interface RatingRow {
  readonly playerId: string;
  readonly rating: number;
  readonly ratedMatches: number;
  readonly lastDelta: number;
}

const byPlayer = (x: RatingRow, y: RatingRow): number =>
  x.playerId < y.playerId ? -1 : x.playerId > y.playerId ? 1 : 0;

/** The rows of a leaderboard as `RatingRow`s, by player id. */
export const ratingRows = (view: LeaderboardView): RatingRow[] =>
  view.rows
    .map((r) => ({
      playerId: r.player.id,
      rating: r.rating,
      ratedMatches: r.ratedMatches,
      lastDelta: r.lastDelta,
    }))
    .sort(byPlayer);

/** Every match of the league that is not deleted, following the pages of `matches.list`. */
export async function allMatches(core: AppCore, ctx: Ctx, leagueId: string): Promise<MatchView[]> {
  const out: MatchView[] = [];
  let before: string | undefined;
  do {
    const input = { leagueId, limit: 200, ...(before === undefined ? {} : { before }) };
    const page = must(await core.matches.list(ctx, input), 'matches.list');
    out.push(...page.matches);
    before = page.next ?? undefined;
  } while (before !== undefined);
  return out;
}

const inPlayOrder = (x: RatedMatch, y: RatedMatch): number =>
  x.playedAt - y.playedAt || (x.matchId < y.matchId ? -1 : x.matchId > y.matchId ? 1 : 0);

/**
 * The leaderboard a full recompute from level 0 gives (spec 4a §5.4), built only from public queries and the
 * domain calculator — independent of the core's rated-history port, projection and stored ratings: the
 * rated, ratable matches that are neither deleted nor voided (spec 4b §4.1) in play order through Elo, then the
 * active members with a rated match.
 */
export async function expectedRows(
  core: AppCore,
  ctx: Ctx,
  leagueId: string,
): Promise<RatingRow[]> {
  const leagues = must(await core.leagues.list(ctx, {}), 'leagues.list');
  const league = leagues.find((l) => l.id === leagueId);
  if (league === undefined) throw new Error(`expectedRows: no league ${leagueId}`);
  const rated = (await allMatches(core, ctx, leagueId))
    .flatMap((m): RatedMatch[] =>
      m.rated && m.status !== 'voided' && m.outcome !== null && isRatable(m.outcome)
        ? [
            {
              matchId: m.id as MatchId,
              playedAt: m.playedAt,
              a: m.a as PlayerId,
              b: m.b as PlayerId,
              winner: m.outcome.winner,
            },
          ]
        : [],
    )
    .sort(inPlayOrder);
  const computed = eloCalculator.recompute({ params: league.eloParams, start: [], matches: rated });
  if (!computed.ok) throw new Error(`expectedRows: recompute failed (${computed.error.code})`);
  const members = must(await core.leagues.members(ctx, { leagueId }), 'leagues.members');
  const active = new Set(members.filter((m) => m.active).map((m) => m.player.id));
  const lastDelta = new Map(computed.value.entries.map((e) => [e.playerId, e.delta]));
  return computed.value.standings
    .filter((s) => s.ratedMatches > 0 && active.has(s.playerId))
    .map((s) => ({
      playerId: s.playerId,
      rating: s.rating,
      ratedMatches: s.ratedMatches,
      lastDelta: lastDelta.get(s.playerId) ?? Number.NaN,
    }))
    .sort(byPlayer);
}
