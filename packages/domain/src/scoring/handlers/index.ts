import type { HandlerMap } from './handler.js';
import { cardIssued } from './card-issued.js';
import { expediteStarted } from './expedite-started.js';
import { letCalled } from './let-called.js';
import { matchStarted } from './match-started.js';
import { pointWon } from './point-won.js';
import { serverCorrected } from './server-corrected.js';
import { sidesSwapped } from './sides-swapped.js';
import { timeoutTaken } from './timeout-taken.js';

export type { HandledType, Handler, HandlerMap } from './handler.js';

/** One handler per event type; `Partial` until every event type is implemented. */
export const handlers: Partial<HandlerMap> = {
  'match.started': matchStarted,
  'point.won': pointWon,
  'server.corrected': serverCorrected,
  'sides.swapped': sidesSwapped,
  'let.called': letCalled,
  'timeout.taken': timeoutTaken,
  'card.issued': cardIssued,
  'expedite.started': expediteStarted,
};
