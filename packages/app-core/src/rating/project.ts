import { ratingCalculators } from '@edgepong/domain/rating';
import type { LeagueRecord } from '../leagues/index.js';
import type { RecordDraft } from '../shared/change-set.js';
import { canonicalJson } from '../shared/canonical-json.js';
import { StorageError, type StorageFailureReason } from '../shared/storage-error.js';
import type { RecordKind } from '../shared/records.js';
import type { RatedHistory } from './rated-history-port.js';
import { ratingEntryId } from './rating-entry.record.js';
import { ratingStandingId } from './rating-standing.record.js';

type Stamps = 'createdAt' | 'updatedAt';
/** The projected fields of a record: what a recompute decides (no timestamps, no version). */
export type ProjectedEntry = Omit<RecordDraft<'ratingEntry'>, Stamps>;
export type ProjectedStanding = Omit<RecordDraft<'ratingStanding'>, Stamps>;
export type ProjectedState = Omit<RecordDraft<'ratingState'>, Stamps>;

/** A league's rating as a full recompute of its history gives it (level 2, spec 4a §5.4). */
export interface RatingProjection {
  /** In play order: per match, player A then player B. */
  readonly entries: readonly ProjectedEntry[];
  /** Ordered by player id. */
  readonly standings: readonly ProjectedStanding[];
  readonly state: ProjectedState;
}

type LeagueRating = LeagueRecord['rating'];

/** The projected fields of a stored or computed entry: drops a record's `version` and timestamps. */
export const entryFields = (e: ProjectedEntry): ProjectedEntry => {
  const { id, leagueId, matchId, playerId, before, after, delta, k } = e;
  return { id, leagueId, matchId, playerId, before, after, delta, k };
};

/** The projected fields of a stored or computed standing. */
export const standingFields = (s: ProjectedStanding): ProjectedStanding => {
  const { id, leagueId, playerId, rating, ratedMatches } = s;
  return { id, leagueId, playerId, rating, ratedMatches };
};

/** The projected fields of a stored or computed state. */
export const stateFields = (s: ProjectedState): ProjectedState => {
  const { id, appliedHistoryVersion, calculatorParamsHash } = s;
  return { id, appliedHistoryVersion, calculatorParamsHash };
};

/** Identifies the calculator and params a projection was computed with: canonical JSON, keys sorted. */
export const paramsHash = ({ calculator, params }: LeagueRating): string =>
  canonicalJson({ calculator, params });

/**
 * Recomputes the rating of `league` from its rated history, from the initial rating on (spec 4a §5.3). Pure.
 * Params the calculator rejects or a match it cannot rate are stored data that should never exist: they throw
 * `STORAGE_CORRUPTED`.
 */
export function project(
  league: Pick<LeagueRecord, 'id' | 'rating'>,
  history: RatedHistory,
): RatingProjection {
  const leagueId = league.id;
  const calculator = ratingCalculators.get(league.rating.calculator);
  if (!calculator.ok) throw corrupted('league', leagueId, calculator.error.code);
  const computed = calculator.value.recompute({
    params: league.rating.params,
    start: [],
    matches: history.matches,
  });
  if (!computed.ok) {
    const { error } = computed;
    throw error.code === 'SAME_PLAYER'
      ? corrupted('match', error.details.matchId, error.code)
      : corrupted('league', leagueId, error.code);
  }
  return {
    entries: computed.value.entries.map((e) => ({
      id: ratingEntryId(e.matchId, e.playerId),
      leagueId,
      ...e,
    })),
    standings: computed.value.standings.map((s) => ({
      id: ratingStandingId(leagueId, s.playerId),
      leagueId,
      ...s,
    })),
    state: {
      id: leagueId,
      appliedHistoryVersion: history.version,
      calculatorParamsHash: paramsHash(league.rating),
    },
  };
}

const corrupted = (kind: RecordKind, id: string, reason: StorageFailureReason) =>
  new StorageError('STORAGE_CORRUPTED', { kind, id, reason });
