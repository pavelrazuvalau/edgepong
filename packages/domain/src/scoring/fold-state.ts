import type { Side } from '../shared/side.js';
import type { MatchRules } from './rules.js';
import type { CardStatus, MatchState } from './state.js';

/**
 * Internal fold state: the public `MatchState` plus bookkeeping that later rules need.
 * `toMatchState` strips the bookkeeping.
 */
export interface FoldState extends MatchState {
  /** First server of the match, as given by `match.started`. */
  readonly firstServer: Side | null;
  /** The serving sequence was flipped by `server.corrected` (Law 2.14). */
  readonly sequenceFlipped: boolean;
  /** Number of manual `sides.swapped` toggles. */
  readonly manualEndsFlips: number;
  /** Left end given by `match.started`. */
  readonly initialLeft: Side | null;
  /**
   * Expedite alternation (Law 2.15), null while expedite is off: `server` serves at total
   * game point `fromPoint`, then service alternates every point. `server` is in RAW sequence
   * space (before the `sequenceFlipped` correction, which `deriveServer` applies afterwards).
   * Re-anchored at `{0, first server of the game}` when a new game starts.
   */
  readonly expediteAnchor: { readonly fromPoint: number; readonly server: Side } | null;
  /**
   * Server of the last rally of the current game, a scored point (`point.won`) or a let
   * (`let.called`); null until one is played and at game start. Penalty points are not rallies and
   * never set it (Law 2.15.3).
   */
  readonly lastRallyServer: Side | null;
  /**
   * Rallies played in the current game: scored points (`point.won`) and let rallies. Penalty points
   * are not rallies (Law 2.5). Reset when a game starts; gates time-outs (HMO 13.1.1).
   */
  readonly ralliesInGame: number;
  /** Ends were already changed in the deciding game (Law 2.13.7). */
  readonly decidingSwapDone: boolean;
  /** A `result.corrected` has been applied. */
  readonly corrected: boolean;
}

const noCards: CardStatus = { warned: false, yellowReds: 0, penaltyPointsAwarded: 0 };

export function initialFoldState(rules: MatchRules): FoldState {
  return {
    rules,
    status: 'not-started',
    games: [],
    current: [0, 0],
    gamesWon: { A: 0, B: 0 },
    server: null,
    receiver: null,
    leftEnd: null,
    gamePoint: null,
    matchPoint: null,
    isDecidingGame: false,
    timeoutsUsed: { A: false, B: false },
    cards: { A: noCards, B: noCards },
    suspendedBy: null,
    expedite: false,
    winner: null,
    outcome: null,
    firstServer: null,
    initialLeft: null,
    sequenceFlipped: false,
    manualEndsFlips: 0,
    expediteAnchor: null,
    lastRallyServer: null,
    ralliesInGame: 0,
    decidingSwapDone: false,
    corrected: false,
  };
}

export function toMatchState(s: FoldState): MatchState {
  return {
    rules: s.rules,
    status: s.status,
    games: s.games,
    current: s.current,
    gamesWon: s.gamesWon,
    server: s.server,
    receiver: s.receiver,
    leftEnd: s.leftEnd,
    gamePoint: s.gamePoint,
    matchPoint: s.matchPoint,
    isDecidingGame: s.isDecidingGame,
    timeoutsUsed: s.timeoutsUsed,
    cards: s.cards,
    suspendedBy: s.suspendedBy,
    expedite: s.expedite,
    winner: s.winner,
    outcome: s.outcome,
  };
}
