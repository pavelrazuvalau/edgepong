import type { HandlerMap } from './handler.js';
import { cardIssued } from './card-issued.js';
import { expediteStarted } from './expedite-started.js';
import { letCalled } from './let-called.js';
import { matchAbandoned } from './match-abandoned.js';
import { matchStarted } from './match-started.js';
import { pointWon } from './point-won.js';
import { resultCorrected } from './result-corrected.js';
import { serverCorrected } from './server-corrected.js';
import { sidesSwapped } from './sides-swapped.js';
import { timeoutTaken } from './timeout-taken.js';

export type { HandledType, Handler, HandlerMap } from './handler.js';

/** One handler per event type (`event.undone` is resolved before folding). */
export const handlers: HandlerMap = {
  'match.started': matchStarted,
  'point.won': pointWon,
  'server.corrected': serverCorrected,
  'sides.swapped': sidesSwapped,
  'let.called': letCalled,
  'timeout.taken': timeoutTaken,
  'card.issued': cardIssued,
  'expedite.started': expediteStarted,
  'match.abandoned': matchAbandoned,
  'result.corrected': resultCorrected,
};
