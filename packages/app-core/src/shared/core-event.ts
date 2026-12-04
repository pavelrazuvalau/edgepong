import type { MatchId } from '@edgepong/domain';
import type { LeagueId } from './ids.js';

/** A fact a command reports after its change set is committed; the caller decides what to dispatch. */
export interface CoreEvent {
  readonly type:
    | 'MatchFinished'
    | 'MatchCorrected'
    | 'MatchDeleted'
    | 'MatchRatedChanged'
    | 'LeagueRatingParamsChanged';
  readonly leagueId: LeagueId;
  readonly matchId?: MatchId;
}
