import {
  isCompleteGame,
  type GameScore,
  type MatchOutcome,
  type MatchRules,
} from '../../../scoring/index.js';
import { other, type Side } from '../../../shared/side.js';

/** One group match reduced to what the standings need, side A first. */
export interface MatchTally {
  winner: Side;
  matchPoints: Readonly<Record<Side, 0 | 1 | 2>>;
  games: Readonly<Record<Side, number>>;
  points: Readonly<Record<Side, number>>;
}

type Kind = MatchOutcome['kind'];
type OutcomeOf<K extends Kind> = MatchOutcome & { readonly kind: K };
type Credits = Pick<MatchTally, 'games' | 'points'>;

/** What a tally needs from the match rules. */
export type TallyRules = Pick<MatchRules, 'gamesToWin' | 'pointsPerGame'>;

const sidesOf = (winner: Side, w: number, l: number): Record<Side, number> =>
  winner === 'A' ? { A: w, B: l } : { A: l, B: w };

const sumPoints = (games: readonly GameScore[]): Record<Side, number> => ({
  A: games.reduce((s, [a]) => s + a, 0),
  B: games.reduce((s, [, b]) => s + b, 0),
});

const gamesWon = (games: readonly GameScore[]): Record<Side, number> => ({
  A: games.filter(([a, b]) => a > b).length,
  B: games.filter(([a, b]) => b > a).length,
});

/**
 * Retired / disqualified (spec §4.5): completed games as played, the winner raised to
 * `gamesToWin`; points as played, including the partial game. Every game but the last is
 * finished (validateRetiredResult); the last counts only when it is a complete game at
 * `pointsPerGame` (`isCompleteGame`, the check `validateResult` uses).
 */
function unfinishedCredits(
  outcome: OutcomeOf<'retired' | 'disqualified'>,
  rules: TallyRules,
): Credits {
  const last = outcome.games.at(-1);
  const finished =
    last !== undefined && isCompleteGame(last, rules.pointsPerGame)
      ? outcome.games
      : outcome.games.slice(0, -1);
  const won = gamesWon(finished);
  const loser = other(outcome.winner);
  return {
    games: sidesOf(outcome.winner, rules.gamesToWin, won[loser]),
    points: sumPoints(outcome.games),
  };
}

const credits: { readonly [K in Kind]: (o: OutcomeOf<K>, r: TallyRules) => Credits } = {
  played: (o) => ({ games: gamesWon(o.games), points: sumPoints(o.games) }),
  retired: unfinishedCredits,
  disqualified: unfinishedCredits,
  walkover: (o, r) => ({ games: sidesOf(o.winner, r.gamesToWin, 0), points: { A: 0, B: 0 } }),
};

function creditsOf<K extends Kind>(outcome: OutcomeOf<K>, rules: TallyRules): Credits {
  const credit: (o: OutcomeOf<K>, r: TallyRules) => Credits = credits[outcome.kind];
  return credit(outcome, rules);
}

/**
 * Match points (Reg 3.7.5.1, TR-10): 2 for a win, 1 for a loss in a played match, 0 for a loss
 * by walkover, retirement or disqualification. Games and points are the tie-break credits.
 */
export function tallyOutcome(outcome: MatchOutcome, rules: TallyRules): MatchTally {
  const loserPoints: 0 | 1 = outcome.kind === 'played' ? 1 : 0;
  const matchPoints: MatchTally['matchPoints'] =
    outcome.winner === 'A' ? { A: 2, B: loserPoints } : { A: loserPoints, B: 2 };
  return { winner: outcome.winner, matchPoints, ...creditsOf(outcome, rules) };
}
