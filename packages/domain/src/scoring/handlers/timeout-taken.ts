import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type TimeoutTaken = Extract<ScoreEvent, { type: 'timeout.taken' }>;

/** One time-out per side per match; `both` needs both unused (Reg 3.4.4.2, 3.4.4.2.6). */
export const timeoutTaken: Handler<TimeoutTaken> = (s, e) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  const taking = e.side === 'both' ? (['A', 'B'] as const) : ([e.side] as const);
  if (taking.some((side) => s.timeoutsUsed[side])) return err(domainError('TIMEOUT_ALREADY_TAKEN'));
  const timeoutsUsed = { ...s.timeoutsUsed };
  for (const side of taking) timeoutsUsed[side] = true;
  return ok({ ...s, timeoutsUsed });
};
