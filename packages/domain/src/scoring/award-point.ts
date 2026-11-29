import type { Side } from '../shared/side.js';
import type { FoldState } from './fold-state.js';
import type { GameScore } from './outcome.js';
import type { MatchRules } from './rules.js';

const SIDES: readonly Side[] = ['A', 'B'];

const pointsOf = (score: GameScore, side: Side): number => (side === 'A' ? score[0] : score[1]);

const plusOne = ([a, b]: GameScore, side: Side): GameScore =>
  side === 'A' ? [a + 1, b] : [a, b + 1];

/** First to `pointsPerGame`, from deuce a `winBy` lead (Law 2.11.1). */
function hasWonGame(score: GameScore, side: Side, rules: MatchRules): boolean {
  const own = pointsOf(score, side);
  const opp = pointsOf(score, side === 'A' ? 'B' : 'A');
  return own >= rules.pointsPerGame && own - opp >= rules.winBy;
}

/** Recomputes `gamePoint`, `matchPoint` and `isDecidingGame` from the score. */
export function withScoreFlags(s: FoldState, rules: MatchRules): FoldState {
  if (s.status !== 'in-progress') {
    return { ...s, gamePoint: null, matchPoint: null, isDecidingGame: false };
  }
  const gamePoint = SIDES.find((side) => hasWonGame(plusOne(s.current, side), side, rules)) ?? null;
  const matchPoint =
    gamePoint !== null && s.gamesWon[gamePoint] + 1 === rules.gamesToWin ? gamePoint : null;
  const isDecidingGame = s.games.length === 2 * rules.gamesToWin - 2;
  return { ...s, gamePoint, matchPoint, isDecidingGame };
}

/** Adds one point; closes the game at the win condition and the match at `gamesToWin`. */
export function awardPoint(s: FoldState, side: Side, rules: MatchRules): FoldState {
  const current = plusOne(s.current, side);
  if (!hasWonGame(current, side, rules)) return withScoreFlags({ ...s, current }, rules);
  const games = [...s.games, current];
  const gamesWon = { ...s.gamesWon, [side]: s.gamesWon[side] + 1 };
  const closed: FoldState = { ...s, games, gamesWon, current: [0, 0] };
  if (gamesWon[side] < rules.gamesToWin) return withScoreFlags(closed, rules);
  return withScoreFlags(
    {
      ...closed,
      status: 'finished',
      winner: side,
      outcome: { kind: 'played', winner: side, games },
    },
    rules,
  );
}
