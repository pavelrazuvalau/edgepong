import { other, type Side } from '../shared/side.js';
import type { GameScore } from './outcome.js';
import type { MatchRules } from './rules.js';
import { thresholds } from './rules.js';

export interface ServeInput {
  readonly firstServer: Side;
  readonly gameIndex: number;
  readonly score: GameScore;
  readonly rules: MatchRules;
  readonly sequenceFlipped: boolean;
  readonly expediteAnchor: { readonly fromPoint: number; readonly server: Side } | null;
}

/** `side` after `n` changes of service. */
const flip = (side: Side, n: number): Side => (n % 2 === 0 ? side : other(side));

/** First server of game `gameIndex` in raw sequence space: the first receiver of the previous game (Law 2.13.6). */
export const gameFirstServer = (firstServer: Side, gameIndex: number): Side =>
  gameIndex % 2 === 0 ? firstServer : other(firstServer);

/**
 * The server derived from the score and the match's serving sequence (Law 2.13, HMO 17.3.2):
 * changes every `servesPerTurn` points, every point from deuce or under expedite.
 */
export function deriveServer(input: ServeInput): Side {
  const { firstServer, gameIndex, score, rules, sequenceFlipped, expediteAnchor } = input;
  const gameFirst = gameFirstServer(firstServer, gameIndex);
  const points = score[0] + score[1];
  const deuceStart = 2 * thresholds(rules).deuceAt;
  const raw =
    expediteAnchor !== null
      ? flip(expediteAnchor.server, points - expediteAnchor.fromPoint)
      : points < deuceStart
        ? flip(gameFirst, Math.floor(points / rules.servesPerTurn))
        : flip(gameFirst, deuceStart / rules.servesPerTurn + (points - deuceStart));
  return sequenceFlipped ? other(raw) : raw;
}
