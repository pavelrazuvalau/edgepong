import { z } from 'zod';
import { PlayerView } from './players.js';

const id = z.string().min(1);
const rating = z.number().int();

/**
 * Recomputes a league's rating projection when it is stale (RT-2); `full: true` rebuilds it even when it is
 * current. `refreshed: false` means it was current and nothing was written.
 */
export const RefreshRatingInput = z.strictObject({
  leagueId: id,
  full: z.boolean().default(false),
});
export type RefreshRatingInput = z.infer<typeof RefreshRatingInput>;

export const RefreshRatingOutput = z.strictObject({ refreshed: z.boolean() }).readonly();
export type RefreshRatingOutput = z.infer<typeof RefreshRatingOutput>;

export const LeaderboardInput = z.strictObject({ leagueId: id });
export type LeaderboardInput = z.infer<typeof LeaderboardInput>;

/** One active member with at least one rated match; `lastDelta` is the Δ of their latest rated match. */
export const LeaderboardRow = z
  .strictObject({
    player: PlayerView,
    rating,
    ratedMatches: z.number().int().positive(),
    lastDelta: rating,
  })
  .readonly();
export type LeaderboardRow = z.infer<typeof LeaderboardRow>;

/**
 * The standings of a league (RT-3), sorted by rating desc, then display name, then player id. `fresh: false`:
 * the stored projection is behind the match history, and these rows were recomputed in memory.
 */
export const LeaderboardView = z
  .strictObject({
    leagueId: id,
    fresh: z.boolean(),
    rows: z.array(LeaderboardRow).readonly(),
  })
  .readonly();
export type LeaderboardView = z.infer<typeof LeaderboardView>;

export const PlayerRatingHistoryInput = z.strictObject({ leagueId: id, playerId: id });
export type PlayerRatingHistoryInput = z.infer<typeof PlayerRatingHistoryInput>;

/** One rated match of the player: the rating before and after it (data for the rating chart). */
export const PlayerRatingEntry = z
  .strictObject({
    matchId: z.string(),
    playedAt: z.number().int().nonnegative(),
    before: rating,
    after: rating,
    delta: rating,
  })
  .readonly();
export type PlayerRatingEntry = z.infer<typeof PlayerRatingEntry>;

/** A player's rated matches in a league, oldest first (`playedAt`, then match id). */
export const PlayerRatingHistoryView = z
  .strictObject({ fresh: z.boolean(), entries: z.array(PlayerRatingEntry).readonly() })
  .readonly();
export type PlayerRatingHistoryView = z.infer<typeof PlayerRatingHistoryView>;

export const VerifyInput = z.strictObject({ leagueId: id });
export type VerifyInput = z.infer<typeof VerifyInput>;

/** Every kind of stored record (the record catalog of the app core). */
export const RecordKind = z.enum([
  'player',
  'localProfile',
  'league',
  'membership',
  'match',
  'matchEvent',
  'leagueHistory',
  'ratingEntry',
  'ratingStanding',
  'ratingState',
  'tournament',
  'tournamentEntry',
  'tournamentHistory',
]);
export type RecordKind = z.infer<typeof RecordKind>;

/**
 * A stored derived record that differs from its recomputation: level 1 = the stored fold of a live match,
 * level 2 = the rating projection (missing, extra or different).
 */
export const VerifyMismatch = z
  .strictObject({ level: z.union([z.literal(1), z.literal(2)]), kind: RecordKind, id: z.string() })
  .readonly();
export type VerifyMismatch = z.infer<typeof VerifyMismatch>;

/**
 * The result of a data check of one league; `ok` = no mismatches. Nothing is written. `fresh: false`: the
 * checked derived data is behind its history (a stale rating projection, spec 4a §5.3) and only its
 * watermark is reported, not its rows, so staleness never looks like corruption. Live match folds are
 * written with their events, so `matches.verify` is always `fresh: true`.
 */
export const VerifyView = z
  .strictObject({
    leagueId: id,
    ok: z.boolean(),
    fresh: z.boolean(),
    mismatches: z.array(VerifyMismatch).readonly(),
  })
  .readonly();
export type VerifyView = z.infer<typeof VerifyView>;
