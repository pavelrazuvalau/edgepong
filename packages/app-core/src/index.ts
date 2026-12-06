/** Re-exported for stores that must tell a well-formed id from corrupt text (they import only the core). */
export { isUuidV7 } from '@edgepong/domain';
export {
  parseEventId,
  parseLeagueId,
  parseMembershipId,
  parseTournamentId,
  type EventId,
  type LeagueId,
  type MembershipId,
  type TournamentId,
} from './shared/ids.js';
export type { Clock } from './shared/clock.js';
export type { IdGenerator } from './shared/id-generator.js';
export type { Ctx } from './shared/ctx.js';
export type { CoreDeps } from './shared/deps.js';
export {
  appError,
  fromZod,
  type AppCoreError,
  type AppCoreErrorCode,
  type AppCoreErrorDetails,
  type AppCoreErrorOf,
  type RecordConflict,
  type ValidationIssue,
} from './shared/app-core-error.js';
export {
  StorageError,
  type StorageErrorCode,
  type StorageErrorDetails,
  type StorageFailureReason,
} from './shared/storage-error.js';
export {
  RECORD_KINDS,
  RECORD_SCHEMAS,
  type AnyRecord,
  type RecordKind,
  type RecordMap,
} from './shared/records.js';
export {
  INDEXES,
  indexesOf,
  type IndexDef,
  type IndexKey,
  type IndexKeyPart,
  type IndexName,
} from './shared/indexes.js';
export {
  ChangeSet,
  type Change,
  type ExpectChange,
  type PutChange,
  type RecordDraft,
  type RemoveChange,
  type ReplaceScopeChange,
  type ScopedKind,
} from './shared/change-set.js';
export type { ConcurrentModification, ReadTx, RecordsByKind, Store } from './shared/store.js';
export { LOCAL_PROFILE_ID, type LocalProfileRecord } from './players/local-profile.record.js';
export type { PlayerRecord } from './players/player.record.js';
export type { MembershipRecord } from './leagues/membership.record.js';
export type { MatchRecord } from './matches/match.record.js';
export type { MatchEventRecord } from './matches/match-event.record.js';
export type { LeagueHistoryRecord } from './matches/league-history.record.js';
export type { TournamentHistoryRecord } from './matches/tournament-history.record.js';
export type { TournamentRecord } from './tournaments/tournament.record.js';
export type { TournamentEntryRecord } from './tournaments/tournament-entry.record.js';
export { ratingEntryId, type RatingEntryRecord } from './rating/rating-entry.record.js';
export { ratingStandingId, type RatingStandingRecord } from './rating/rating-standing.record.js';
export type { RatingStateRecord } from './rating/rating-state.record.js';
export type { CoreEvent, LeagueRatingParamsChanged, MatchEvent } from './shared/core-event.js';
export type {
  BusinessLog,
  BusinessLogEvent,
  CoreLogger,
  DataLogEvent,
  LogEvent,
  LogFields,
  RefreshLogEvent,
  UseCaseLogEvent,
} from './shared/logger.js';
export {
  defineCommand,
  defineQuery,
  type Command,
  type CommandResult,
  type Decision,
  type Query,
} from './shared/use-case.js';
export {
  createPlayer,
  getProfile,
  listPlayers,
  playerReader,
  renamePlayer,
  setUpProfile,
  toPlayerView,
  type PlayerReader,
} from './players/index.js';
export {
  addMember,
  checkRules,
  createLeague,
  leagueReader,
  listLeagues,
  listMembers,
  memberPort,
  membershipReader,
  removeMember,
  toLeagueView,
  toMemberView,
  updateLeagueSettings,
  type LeagueReader,
  type LeagueRecord,
  type MemberPort,
  type MembershipReader,
} from './leagues/index.js';
export {
  appendEvents,
  bumpHistory,
  correctResult,
  deleteMatch,
  getMatch,
  listMatches,
  liveState,
  matchReader,
  ratedHistory,
  readView,
  recordResult,
  requireConfirmation,
  setRated,
  startMatch,
  toMatchView,
  verifyMatches,
  type Confirmation,
  type MatchReader,
  type RatedHistory,
  type RatedHistoryPort,
} from './matches/index.js';
export {
  leaderboard,
  paramsHash,
  playerRatingHistory,
  project,
  refreshRating,
  verifyRating,
  type ProjectedEntry,
  type ProjectedStanding,
  type ProjectedState,
  type RatingProjection,
} from './rating/index.js';
export { createAppCore, type AppCore, type Member } from './composition.js';
