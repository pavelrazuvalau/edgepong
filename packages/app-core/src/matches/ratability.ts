import { isRatable } from '@edgepong/domain/scoring';
import type { RecordDraft } from '../shared/change-set.js';

/**
 * Whether a match counts for its league's rating now (spec 4a §5.3): rated, not deleted, not voided (spec 4b
 * §4.1: a voided match keeps its outcome but leaves the rating like a deleted one), and its outcome is ratable
 * (ADR-0008: played to the end). A command that changes this, or changes the outcome of a match for which it
 * holds before or after, bumps the league's history watermark.
 */
export const countsForRating = (
  m: Pick<RecordDraft<'match'>, 'rated' | 'deletedAt' | 'outcome' | 'status'>,
): boolean =>
  m.rated &&
  m.deletedAt === null &&
  m.status !== 'voided' &&
  m.outcome !== null &&
  isRatable(m.outcome);

/**
 * Whether a match is shown and listed as rated (`MatchView.rated`, the `rated` filter of `matches.list`): its
 * `rated` flag, but never for a voided match (spec 4b §4.1: it left the rating for good). A live or unratable
 * rated match still shows `true`: it is meant to count once it ends as one.
 */
export const shownRated = (m: Pick<RecordDraft<'match'>, 'rated' | 'status'>): boolean =>
  m.rated && m.status !== 'voided';
