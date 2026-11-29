import type { HandlerMap } from './handler.js';
import { matchStarted } from './match-started.js';
import { pointWon } from './point-won.js';

export type { HandledType, Handler, HandlerMap } from './handler.js';

/** One handler per event type; `Partial` until every event type is implemented. */
export const handlers: Partial<HandlerMap> = {
  'match.started': matchStarted,
  'point.won': pointWon,
};
