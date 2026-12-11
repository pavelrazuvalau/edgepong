import type { LiveMatchState } from '@edgepong/contracts';
import { err, ok, type Result, type Side } from '@edgepong/domain';
import { isCompleteGame, validateRetiredResult, type GameScore } from '@edgepong/domain/scoring';

/** The score the edit form asks for (spec §7.2): the finished games and the game in play. */
export interface ScoreEditTarget {
  readonly games: readonly GameScore[];
  readonly current: GameScore;
}

/**
 * Why a target cannot be reached by adding points: a score below the current one (points are removed with undo),
 * a change to a game already finished, or a score no game reaches by the rules (a finished game that is not won,
 * a game in play that is already won or past its end). `decides-match`: the finished games already decide the
 * match — an edit never ends one (finish with the last point, or use Enter result).
 */
export type ScoreEditError =
  'lower-than-current' | 'finished-game-changed' | 'invalid-game' | 'decides-match';

const sameScore = (x: GameScore, y: GameScore | undefined): boolean =>
  y !== undefined && x[0] === y[0] && x[1] === y[1];

const below = (to: GameScore, from: GameScore): boolean => to[0] < from[0] || to[1] < from[1];

/**
 * The sides of the `point.won` events that take `state` to `target` (spec §7.2, edit form), or why it cannot.
 * Each game is filled from its current score, the trailing side first and the side that ends lower on a tie,
 * so neither side ever leads by two before the game's last point and the winner of a finished game scores last:
 * no game ends before its target. Whether a score is a legal game is the domain's call (`isCompleteGame`,
 * `validateRetiredResult`), never the client's; the specs prove every plan with `foldMatch`.
 */
export function planScoreEdit(
  state: LiveMatchState,
  target: ScoreEditTarget,
): Result<readonly Side[], ScoreEditError> {
  if (!state.games.every((game, i) => sameScore(game, target.games[i]))) {
    return err('finished-game-changed');
  }
  const ends = [...target.games.slice(state.games.length), target.current];
  const starts = ends.map((_, i): GameScore => (i === 0 ? state.current : [0, 0]));
  if (ends.some((to, i) => below(to, starts[i] ?? [0, 0]))) return err('lower-than-current');
  const playable = checkPlayable(state.rules, target);
  if (!playable.ok) return playable;
  return ok(ends.flatMap((to, i) => pointsBetween(starts[i] ?? [0, 0], to)));
}

/**
 * Finished games that are won, a game in play that is not, and no winner yet: what a retirement at this score
 * would accept (`validateRetiredResult`), less a game in play that is already complete. Its `after-decided`
 * (a winner before the last game) is `decides-match`.
 */
function checkPlayable(
  rules: LiveMatchState['rules'],
  target: ScoreEditTarget,
): Result<void, 'invalid-game' | 'decides-match'> {
  if (isCompleteGame(target.current, rules.pointsPerGame)) return err('invalid-game');
  const checked = validateRetiredResult(rules, [...target.games, target.current], 'A', 'retired');
  if (checked.ok) return ok(undefined);
  return err(checked.error.details.problem === 'after-decided' ? 'decides-match' : 'invalid-game');
}

/**
 * The points from `from` to `to` in one game: the trailing side first; on a tie, the side that ends lower. From
 * `[0, 0]` to a finished game, the winner scores last and nobody leads by two before it, so the game ends exactly
 * at `to` (also used by `projectOutcome`).
 */
export function pointsBetween(from: GameScore, to: GameScore): Side[] {
  const onTie: Side = to[0] < to[1] ? 'A' : 'B';
  let [a, b] = from;
  const sides: Side[] = [];
  while (a < to[0] || b < to[1]) {
    const side: Side = a >= to[0] ? 'B' : b >= to[1] ? 'A' : a === b ? onTie : a < b ? 'A' : 'B';
    sides.push(side);
    if (side === 'A') a += 1;
    else b += 1;
  }
  return sides;
}
