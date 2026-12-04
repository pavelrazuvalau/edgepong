import { domainError, type DomainError } from '../shared/domain-error.js';
import { err, ok, type Result } from '../shared/result.js';
import type { Side } from '../shared/side.js';
import type { GameScore, MatchOutcome } from './outcome.js';
import type { MatchRules, PointsPerGame } from './rules.js';

export type ResultErrorCode = 'RESULT_INVALID';

export type ResultProblem =
  'score' | 'incomplete' | 'margin' | 'after-decided' | 'not-decided' | 'winner-mismatch';
/** `game` = index of the offending game in the submitted list. */
export type ResultErrorDetails = { readonly game: number; readonly problem: ResultProblem };
export type ResultError = DomainError<ResultErrorCode, ResultErrorDetails>;
type Validation = Result<MatchOutcome, ResultError>;

const invalid = (game: number, problem: ResultProblem): ResultError =>
  domainError('RESULT_INVALID', { game, problem });

const isScore = (x: number): boolean => Number.isInteger(x) && x >= 0;

/** The game ended by the rules (Law 2.11.1), or null when the score is not a finished game. */
function gameProblem(
  [a, b]: GameScore,
  rules: Pick<MatchRules, 'pointsPerGame' | 'winBy'>,
): 'incomplete' | 'margin' | null {
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  if (high < rules.pointsPerGame) return 'incomplete';
  const deuce = low >= rules.pointsPerGame - 1;
  const valid = deuce ? high - low === rules.winBy : high === rules.pointsPerGame;
  return valid ? null : 'margin';
}

/** A finished game at `pointsPerGame` (Law 2.11.1), by the same check as `validateResult`. */
export const isCompleteGame = (game: GameScore, pointsPerGame: PointsPerGame): boolean =>
  gameProblem(game, { pointsPerGame, winBy: 2 }) === null;

/** A score a game can reach while it is still being played (nobody has won yet). */
const isPartial = ([a, b]: GameScore, rules: MatchRules): boolean =>
  Math.max(a, b) < rules.pointsPerGame || Math.abs(a - b) < rules.winBy;

interface Tally {
  readonly wins: Record<Side, number>;
  readonly winner: Side | null;
}

/**
 * Walks the games: each must be finished (`lastMayBePartial` relaxes the last one) and none may
 * follow the game that decided the match. Returns the tally or the offending game.
 */
function tally(
  rules: MatchRules,
  games: readonly GameScore[],
  lastMayBePartial: boolean,
): Result<Tally, ResultError> {
  const wins: Record<Side, number> = { A: 0, B: 0 };
  let winner: Side | null = null;
  for (const [index, game] of games.entries()) {
    if (!isScore(game[0]) || !isScore(game[1])) return err(invalid(index, 'score'));
    if (winner !== null) return err(invalid(index, 'after-decided'));
    const partial = lastMayBePartial && index === games.length - 1 && isPartial(game, rules);
    if (partial) continue;
    const problem = gameProblem(game, rules);
    if (problem !== null) return err(invalid(index, problem));
    const side: Side = game[0] > game[1] ? 'A' : 'B';
    wins[side] += 1;
    if (wins[side] === rules.gamesToWin) winner = side;
  }
  return ok({ wins, winner });
}

/** After-the-fact result of a match played to the end (MT-2): every game finished, no game after the decider. */
export function validateResult(rules: MatchRules, games: readonly GameScore[]): Validation {
  const counted = tally(rules, games, false);
  if (!counted.ok) return counted;
  const { winner } = counted.value;
  if (winner === null) return err(invalid(games.length, 'not-decided'));
  return ok({ kind: 'played', winner, games });
}

/**
 * A retirement or disqualification: like `validateResult`, but the last game may be partial and
 * the match must be open; a complete match is `after-decided` at the last game index. A trailing
 * [0,0] game is accepted (the fold itself omits it).
 */
export function validateRetiredResult(
  rules: MatchRules,
  games: readonly GameScore[],
  winner: Side,
  kind: 'retired' | 'disqualified',
): Validation {
  const counted = tally(rules, games, true);
  if (!counted.ok) return counted;
  if (counted.value.winner !== null) return err(invalid(games.length - 1, 'after-decided'));
  return ok({ kind, winner, games });
}

type Kind = MatchOutcome['kind'];
type OutcomeOf<K extends Kind> = MatchOutcome & { readonly kind: K };

const validators: {
  readonly [K in Kind]: (rules: MatchRules, outcome: OutcomeOf<K>) => Validation;
} = {
  played: (rules, outcome) => {
    const result = validateResult(rules, outcome.games);
    if (!result.ok) return result;
    if (result.value.winner !== outcome.winner) {
      return err(invalid(outcome.games.length - 1, 'winner-mismatch'));
    }
    return ok(outcome);
  },
  retired: (rules, o) => validateRetiredResult(rules, o.games, o.winner, 'retired'),
  disqualified: (rules, o) => validateRetiredResult(rules, o.games, o.winner, 'disqualified'),
  walkover: (_rules, outcome) => ok(outcome),
};

function dispatch<K extends Kind>(rules: MatchRules, outcome: OutcomeOf<K>): Validation {
  const validate: (rules: MatchRules, outcome: OutcomeOf<K>) => Validation =
    validators[outcome.kind];
  return validate(rules, outcome);
}

/** Validates any outcome kind (used by `result.corrected`); dispatches on `outcome.kind` through a lookup. */
export function validateOutcome(rules: MatchRules, outcome: MatchOutcome): Validation {
  return dispatch(rules, outcome);
}
