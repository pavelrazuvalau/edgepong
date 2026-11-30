import { ok } from '../../shared/result.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type LetCalled = Extract<ScoreEvent, { type: 'let.called' }>;

/** Changes nothing but remembers the interrupted rally for the expedite server rule (HMO 15.2.1). */
export const letCalled: Handler<LetCalled> = (s) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  return ok({ ...s, lastWasLet: true });
};
