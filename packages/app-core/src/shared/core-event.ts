import type { MatchId } from '@edgepong/domain';
import type { LeagueId } from './ids.js';

/** A change to one match of a league; the caller refreshes the league's rating. */
export interface MatchEvent {
  readonly type: 'MatchFinished' | 'MatchCorrected' | 'MatchDeleted' | 'MatchRatedChanged';
  readonly leagueId: LeagueId;
  readonly matchId: MatchId;
}

/** A league's rating parameters changed: every match of it is rated anew. */
export interface LeagueRatingParamsChanged {
  readonly type: 'LeagueRatingParamsChanged';
  readonly leagueId: LeagueId;
}

/** A fact a command reports after its change set is committed; the caller decides what to dispatch. */
export type CoreEvent = MatchEvent | LeagueRatingParamsChanged;
