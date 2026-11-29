import { ok } from '../../shared/result.js';
import { withDerived } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type SidesSwapped = Extract<ScoreEvent, { type: 'sides.swapped' }>;

/** Manual toggle of the ends. */
export const sidesSwapped: Handler<SidesSwapped> = (s, _e: SidesSwapped, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  return ok(withDerived({ ...s, manualEndsFlips: s.manualEndsFlips + 1 }, rules));
};
