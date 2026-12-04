import { ok } from '../../shared/result.js';
import { withDerived } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type ServerCorrected = Extract<ScoreEvent, { type: 'server.corrected' }>;

/** Flips the serving sequence when the given server differs from the derived one (Law 2.14). */
export const serverCorrected: Handler<ServerCorrected> = (s, e, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  if (s.server === e.server) return ok(s);
  return ok(withDerived({ ...s, sequenceFlipped: !s.sequenceFlipped }, rules));
};
