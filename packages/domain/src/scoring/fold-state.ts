import type { Side } from '../shared/side.js';
import type { MatchRules } from './rules.js';
import type { MatchOutcome } from './outcome.js';
import type { CardStatus, MatchState, MatchStatus, OverState } from './state.js';

/** `MatchState` fields that do not depend on `status`. */
type SharedFields = Omit<
  MatchState,
  'status' | 'server' | 'receiver' | 'leftEnd' | 'winner' | 'outcome'
>;

/**
 * Internal fold state: the fields of `MatchState` without the per-status narrowing (handlers
 * update them one by one), plus bookkeeping that later rules need. `toMatchState` checks the
 * per-status invariants and strips the bookkeeping.
 */
export interface FoldState extends SharedFields {
  readonly status: MatchStatus;
  readonly server: Side | null;
  readonly receiver: Side | null;
  readonly leftEnd: Side | null;
  readonly winner: Side | null;
  readonly outcome: MatchOutcome | null;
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

/** A fold state that breaks its status invariants is a programming error in a handler. */
function invariant(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid fold state: ${message}`);
}

const sharedFields = (s: FoldState): SharedFields => ({
  rules: s.rules,
  games: s.games,
  current: s.current,
  gamesWon: s.gamesWon,
  gamePoint: s.gamePoint,
  matchPoint: s.matchPoint,
  isDecidingGame: s.isDecidingGame,
  timeoutsUsed: s.timeoutsUsed,
  cards: s.cards,
  suspendedBy: s.suspendedBy,
  expedite: s.expedite,
});

/** Finished: winner and outcome; abandoned: both, or neither (reason `other`). Nobody serves. */
function toOverState(s: FoldState, status: OverState['status']): OverState {
  const { server, receiver, leftEnd, winner, outcome } = s;
  invariant(server === null && receiver === null, 'over with a server');
  const over = { ...sharedFields(s), server, receiver, leftEnd };
  if (status === 'finished') {
    invariant(winner !== null && outcome !== null, 'finished without a winner or an outcome');
    return { ...over, status, winner, outcome };
  }
  if (winner !== null && outcome !== null) return { ...over, status, winner, outcome };
  invariant(winner === null && outcome === null, 'abandoned with only one of winner and outcome');
  return { ...over, status, winner, outcome };
}

/** Projects the fold state onto the `MatchState` variant of its status, checking its invariants. */
export function toMatchState(s: FoldState): MatchState {
  const { status, server, receiver, leftEnd, winner, outcome } = s;
  if (status === 'finished' || status === 'abandoned') return toOverState(s, status);
  invariant(winner === null && outcome === null, `${status} with a result`);
  if (status === 'not-started') {
    invariant(
      server === null && receiver === null && leftEnd === null,
      'not-started with a server or an end',
    );
    return { ...sharedFields(s), status, server, receiver, leftEnd, winner, outcome };
  }
  invariant(
    server !== null && receiver !== null && leftEnd !== null,
    'in-progress without server, receiver or left end',
  );
  return { ...sharedFields(s), status, server, receiver, leftEnd, winner, outcome };
}
