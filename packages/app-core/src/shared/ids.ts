import { isUuidV7, type Brand } from '@edgepong/domain';

export type LeagueId = Brand<string, 'LeagueId'>;
export type MembershipId = Brand<string, 'MembershipId'>;
/** The id a scorer gives each submitted `ScoreEvent`: the idempotency key of appending events. */
export type EventId = Brand<string, 'EventId'>;
export type TournamentId = Brand<string, 'TournamentId'>;

/** Brands `s` as a `LeagueId` when it is a UUID v7, else null. */
export const parseLeagueId = (s: string): LeagueId | null => (isUuidV7(s) ? (s as LeagueId) : null);

/** Brands `s` as a `MembershipId` when it is a UUID v7, else null. */
export const parseMembershipId = (s: string): MembershipId | null =>
  isUuidV7(s) ? (s as MembershipId) : null;

/** Brands `s` as an `EventId` when it is a UUID v7, else null. */
export const parseEventId = (s: string): EventId | null => (isUuidV7(s) ? (s as EventId) : null);

/** Brands `s` as a `TournamentId` when it is a UUID v7, else null. */
export const parseTournamentId = (s: string): TournamentId | null =>
  isUuidV7(s) ? (s as TournamentId) : null;
