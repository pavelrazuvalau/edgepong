import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import { other } from '../../shared/side.js';
import { withDerived } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import { thresholds } from '../rules.js';
import { deriveServer } from '../serve.js';
import type { FoldState } from '../fold-state.js';
import type { MatchRules } from '../rules.js';
import type { Side } from '../../shared/side.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type ExpediteStarted = Extract<ScoreEvent, { type: 'expedite.started' }>;

/**
 * Who serves the next point (Law 2.15.3, HMO 15.2.1): with the ball in play when the time limit was
 * reached, the server of the interrupted rally; otherwise the receiver of the preceding rally, a
 * scored point or a let (Law 2.5). Penalty points are not rallies; with no rally yet in this game,
 * the game's first server by match order (HMO 15.1.3). A later `server.corrected` does not rewrite
 * who served that rally.
 */
function nextServer(s: FoldState, rules: MatchRules, firstServer: Side, ballInPlay: boolean): Side {
  if (ballInPlay) return deriveServerAt(s, rules, firstServer, s.current[0] + s.current[1]);
  // No rally played in this game yet (possibly a game opened by a carried penalty): its first server.
  if (s.lastRallyServer === null) return deriveServerAt(s, rules, firstServer, 0);
  return other(s.lastRallyServer);
}

/** The actual server (sequence flip included) of the point played after `points` points. */
const deriveServerAt = (s: FoldState, rules: MatchRules, firstServer: Side, points: number): Side =>
  deriveServer({
    firstServer,
    gameIndex: s.games.length,
    score: [points, 0],
    rules,
    sequenceFlipped: s.sequenceFlipped,
    expediteAnchor: null,
  });

/** Starts the expedite system for the rest of the match (Law 2.15). */
export const expediteStarted: Handler<ExpediteStarted> = (s, e: ExpediteStarted, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  const points = s.current[0] + s.current[1];
  if (s.expedite || points >= thresholds(rules).expediteMaxTotal || s.firstServer === null) {
    return err(domainError('EXPEDITE_NOT_ALLOWED'));
  }
  const actual = nextServer(s, rules, s.firstServer, e.ballInPlay);
  // The anchor lives in raw sequence space: `deriveServer` applies the flip afterwards.
  const server = s.sequenceFlipped ? other(actual) : actual;
  return ok(
    withDerived({ ...s, expedite: true, expediteAnchor: { fromPoint: points, server } }, rules),
  );
};
