import type { Side } from '../shared/side.js';
import { other } from '../shared/side.js';
import { deriveLeftEnd } from './ends.js';
import { deriveServer, gameFirstServer } from './serve.js';
import { thresholds } from './rules.js';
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

/**
 * Derives server, receiver and left end from the score (Law 2.13); the deciding-game ends
 * swap latches once when a side first reaches `endsSwapAt` (Law 2.13.7).
 */
export function withDerived(s: FoldState, rules: MatchRules): FoldState {
  if (s.status !== 'in-progress' || s.firstServer === null || s.initialLeft === null) return s;
  const reached = Math.max(s.current[0], s.current[1]) >= thresholds(rules).endsSwapAt;
  const decidingSwapDone =
    s.decidingSwapDone || (s.isDecidingGame && rules.swapEndsInDecider && reached);
  const gameIndex = s.games.length;
  const server = deriveServer({
    firstServer: s.firstServer,
    gameIndex,
    score: s.current,
    rules,
    sequenceFlipped: s.sequenceFlipped,
    expediteAnchor: s.expediteAnchor,
  });
  const leftEnd = deriveLeftEnd({
    initialLeft: s.initialLeft,
    gameIndex,
    decidingSwapDone,
    manualFlips: s.manualEndsFlips,
  });
  return { ...s, decidingSwapDone, server, receiver: other(server), leftEnd };
}

/** Recomputes `gamePoint`, `matchPoint` and `isDecidingGame` from the score, then serve and ends. */
export function withScoreFlags(s: FoldState, rules: MatchRules): FoldState {
  if (s.status !== 'in-progress') {
    const over = s.status === 'finished' || s.status === 'abandoned';
    const idle = { gamePoint: null, matchPoint: null, isDecidingGame: false };
    // Once the match is over nobody serves; `leftEnd` keeps its last value.
    return over ? { ...s, ...idle, server: null, receiver: null } : { ...s, ...idle };
  }
  const gamePoint = SIDES.find((side) => hasWonGame(plusOne(s.current, side), side, rules)) ?? null;
  const matchPoint =
    gamePoint !== null && s.gamesWon[gamePoint] + 1 === rules.gamesToWin ? gamePoint : null;
  const isDecidingGame = s.games.length === 2 * rules.gamesToWin - 2;
  return withDerived({ ...s, gamePoint, matchPoint, isDecidingGame }, rules);
}

/**
 * Adds one point (rally or penalty; `lastRallyServer` is the rally handlers' business); closes the
 * game at the win condition and the match at `gamesToWin`.
 */
export function awardPoint(s: FoldState, side: Side, rules: MatchRules): FoldState {
  const current = plusOne(s.current, side);
  if (!hasWonGame(current, side, rules)) return withScoreFlags({ ...s, current }, rules);
  const games = [...s.games, current];
  const gamesWon = { ...s.gamesWon, [side]: s.gamesWon[side] + 1 };
  // Expedite alternates from the first point of every later game (HMO 15.1.3, 18th ed. 2026).
  const expediteAnchor =
    s.expediteAnchor !== null && s.firstServer !== null
      ? { fromPoint: 0, server: gameFirstServer(s.firstServer, games.length) }
      : s.expediteAnchor;
  const closed: FoldState = {
    ...s,
    games,
    gamesWon,
    current: [0, 0],
    ralliesInGame: 0,
    lastRallyServer: null,
    expediteAnchor,
  };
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
