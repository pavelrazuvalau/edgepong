import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type TimeoutTaken = Extract<ScoreEvent, { type: 'timeout.taken' }>;

/**
 * One time-out per side per match; `both` needs both unused (Reg 3.4.4.2, 3.4.4.2.6). Allowed only
 * between rallies after the start of a game (Reg 3.4.4.2.3, HMO 13.1.1): not at 0:0, i.e. not right
 * after `match.started` and not between games. A game opened at 0:1 by a carried-over penalty point
 * counts as started (`a + b > 0`); this edge is accepted.
 */
export const timeoutTaken: Handler<TimeoutTaken> = (s, e) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  if (s.current[0] + s.current[1] === 0) return err(domainError('TIMEOUT_NOT_ALLOWED'));
  const taking = e.side === 'both' ? (['A', 'B'] as const) : ([e.side] as const);
  if (taking.some((side) => s.timeoutsUsed[side])) return err(domainError('TIMEOUT_ALREADY_TAKEN'));
  const timeoutsUsed = { ...s.timeoutsUsed };
  for (const side of taking) timeoutsUsed[side] = true;
  return ok({ ...s, timeoutsUsed });
};
