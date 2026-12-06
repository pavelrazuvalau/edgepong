import type { z } from 'zod';
import { LeagueRecord } from '../leagues/league.record.js';
import { MembershipRecord } from '../leagues/membership.record.js';
import { LeagueHistoryRecord } from '../matches/league-history.record.js';
import { MatchEventRecord } from '../matches/match-event.record.js';
import { MatchRecord } from '../matches/match.record.js';
import { TournamentHistoryRecord } from '../matches/tournament-history.record.js';
import { LocalProfileRecord } from '../players/local-profile.record.js';
import { PlayerRecord } from '../players/player.record.js';
import { RatingEntryRecord } from '../rating/rating-entry.record.js';
import { RatingStandingRecord } from '../rating/rating-standing.record.js';
import { RatingStateRecord } from '../rating/rating-state.record.js';
import { TournamentEntryRecord } from '../tournaments/tournament-entry.record.js';
import { TournamentRecord } from '../tournaments/tournament.record.js';

/**
 * Every stored record kind and its schema (spec 4a §5.1, 4b §4.1). The schemas live with the context that owns the
 * record; this is the one catalog both stores use (the IndexedDB store parses every record it reads with it).
 */
export const RECORD_SCHEMAS = {
  player: PlayerRecord,
  localProfile: LocalProfileRecord,
  league: LeagueRecord,
  membership: MembershipRecord,
  match: MatchRecord,
  matchEvent: MatchEventRecord,
  leagueHistory: LeagueHistoryRecord,
  ratingEntry: RatingEntryRecord,
  ratingStanding: RatingStandingRecord,
  ratingState: RatingStateRecord,
  tournament: TournamentRecord,
  tournamentEntry: TournamentEntryRecord,
  tournamentHistory: TournamentHistoryRecord,
} as const;

export type RecordKind = keyof typeof RECORD_SCHEMAS;
export type RecordMap = { readonly [K in RecordKind]: z.infer<(typeof RECORD_SCHEMAS)[K]> };
export type AnyRecord = RecordMap[RecordKind];

export const RECORD_KINDS: readonly RecordKind[] = Object.freeze(
  Object.keys(RECORD_SCHEMAS) as RecordKind[],
);
