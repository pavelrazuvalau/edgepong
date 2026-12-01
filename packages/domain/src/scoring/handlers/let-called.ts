import { ok } from '../../shared/result.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type LetCalled = Extract<ScoreEvent, { type: 'let.called' }>;

/**
 * A let rally is a rally (Law 2.5): it changes no score but counts for the time-out gate (HMO 13.1.1)
 * and is the preceding rally whose receiver serves when expedite starts with the ball not in play
 * (Law 2.15.3).
 */
export const letCalled: Handler<LetCalled> = (s) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  return ok({ ...s, ralliesInGame: s.ralliesInGame + 1, lastRallyServer: s.server });
};
