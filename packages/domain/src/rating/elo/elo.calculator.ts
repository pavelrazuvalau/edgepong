import { domainError } from '../../shared/domain-error.js';
import type { PlayerId } from '../../shared/ids.js';
import { err, ok } from '../../shared/result.js';
import type {
  PlayerRating,
  RatingCalculator,
  RatingEntry,
  RatingError,
  RatingErrorDetails,
  RatedMatch,
  StartingRating,
} from '../calculator.js';
import { expectedScoreE9 } from './expected.js';
import { kFactor } from './k-factor.js';
import { validateEloParams, type EloParams } from './params.js';
import { roundHalfAwayFromZero } from './round.js';

interface Participant {
  readonly playerId: PlayerId;
  readonly own: PlayerRating;
  readonly opponent: PlayerRating;
  readonly won: boolean;
}

function entryFor(params: EloParams, match: RatedMatch, who: Participant): RatingEntry {
  const { playerId, own, opponent, won } = who;
  const k = kFactor(params, own.ratedMatches);
  // k and the e9 values are integers, so the product is exact and the single IEEE division is
  // correctly rounded: the delta is the same on every engine.
  const delta = roundHalfAwayFromZero(
    (k * ((won ? 1e9 : 0) - expectedScoreE9(own.rating, opponent.rating))) / 1e9,
  );
  return {
    matchId: match.matchId,
    playerId,
    before: own.rating,
    after: own.rating + delta,
    delta,
    k,
  };
}

/** Plain code-unit comparison, locale-independent (deterministic across hosts). */
function compareCodeUnits(x: string, y: string): number {
  if (x === y) return 0;
  return x < y ? -1 : 1;
}

function byPlayedAtThenId(x: RatedMatch, y: RatedMatch): number {
  if (x.playedAt !== y.playedAt) return x.playedAt - y.playedAt;
  return compareCodeUnits(x.matchId, y.matchId);
}

type StartField = RatingErrorDetails['START_INVALID']['field'];

/** The field that makes `s` unusable as a starting rating, given the players already `seen`. */
function badField(s: StartingRating, seen: ReadonlySet<PlayerId>): StartField | undefined {
  if (seen.has(s.playerId)) return 'playerId';
  if (!Number.isInteger(s.rating)) return 'rating';
  if (!Number.isInteger(s.ratedMatches) || s.ratedMatches < 0) return 'ratedMatches';
  return undefined;
}

/** The first starting rating a recompute cannot start from (see `START_INVALID`), or undefined. */
function invalidStart(start: readonly StartingRating[]): RatingError | undefined {
  const seen = new Set<PlayerId>();
  for (const s of start) {
    const field = badField(s, seen);
    if (field !== undefined) return domainError('START_INVALID', { playerId: s.playerId, field });
    seen.add(s.playerId);
  }
  return undefined;
}

export const eloCalculator: RatingCalculator<EloParams> = {
  id: 'elo',
  validateParams: validateEloParams,
  /**
   * Sorts a copy of `matches` by `(playedAt, matchId)` (the input is not mutated) and processes
   * them in that order. All-or-nothing: an invalid starting rating (`START_INVALID`) or a `SAME_PLAYER`
   * match anywhere in the list yields the error and no partial output. `start` is never mutated; `standings` is sorted
   * by `playerId` (code-unit order).
   */
  recompute({ params, start, matches }) {
    const invalid = invalidStart(start);
    if (invalid !== undefined) return err(invalid);
    const standings = new Map<PlayerId, PlayerRating>(
      start.map(({ playerId, rating, ratedMatches }) => [playerId, { rating, ratedMatches }]),
    );
    const entries: RatingEntry[] = [];
    const current = (id: PlayerId): PlayerRating =>
      standings.get(id) ?? { rating: params.initialRating, ratedMatches: 0 };
    for (const match of [...matches].sort(byPlayedAtThenId)) {
      if (match.a === match.b) {
        return err(domainError('SAME_PLAYER', { matchId: match.matchId }));
      }
      const ra = current(match.a);
      const rb = current(match.b);
      const ea = entryFor(params, match, {
        playerId: match.a,
        own: ra,
        opponent: rb,
        won: match.winner === 'A',
      });
      const eb = entryFor(params, match, {
        playerId: match.b,
        own: rb,
        opponent: ra,
        won: match.winner === 'B',
      });
      entries.push(ea, eb);
      standings.set(match.a, { rating: ea.after, ratedMatches: ra.ratedMatches + 1 });
      standings.set(match.b, { rating: eb.after, ratedMatches: rb.ratedMatches + 1 });
    }
    const sorted = [...standings]
      .map(([playerId, rating]) => ({ playerId, ...rating }))
      .sort((x, y) => compareCodeUnits(x.playerId, y.playerId));
    return ok({ entries, standings: sorted });
  },
};
