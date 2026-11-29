import { ok } from '../../shared/result.js';
import { awardPoint } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import type { Handler } from './handler.js';
import { requireInPlay } from './guards.js';

type PointWon = Extract<ScoreEvent, { type: 'point.won' }>;

export const pointWon: Handler<PointWon> = (s, e, rules) => {
  const inPlay = requireInPlay(s);
  if (!inPlay.ok) return inPlay;
  return ok(awardPoint(s, e.side, rules));
};
