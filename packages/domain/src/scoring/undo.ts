import { err, ok, type Result } from '../shared/result.js';
import { domainError } from '../shared/domain-error.js';
import type { ScoreEvent, ScoringError } from './events.js';

/** An effective event with its index in the input log (for `atIndex`). */
export interface IndexedEvent {
  readonly event: ScoreEvent;
  readonly index: number;
}

/** Event types an `event.undone` may remove (`match.started` and `result.corrected` are not). */
export const UNDOABLE: ReadonlySet<ScoreEvent['type']> = new Set([
  'point.won',
  'let.called',
  'timeout.taken',
  'card.issued',
  'expedite.started',
  'server.corrected',
  'sides.swapped',
  'match.abandoned',
]);

/**
 * Normalizes the log: each `event.undone` removes the newest effective event. Nothing to remove
 * (empty log or only `match.started`) is `NOTHING_TO_UNDO`; a `result.corrected` on top cannot
 * be undone (`UNDO_AFTER_CORRECTION`). Errors carry the index of the undo in the original log.
 */
export function resolveUndos(
  events: readonly ScoreEvent[],
): Result<readonly IndexedEvent[], ScoringError> {
  const stack: IndexedEvent[] = [];
  for (const [index, event] of events.entries()) {
    if (event.type !== 'event.undone') {
      stack.push({ event, index });
      continue;
    }
    const top = stack.at(-1);
    if (top === undefined || !UNDOABLE.has(top.event.type)) {
      const code =
        top?.event.type === 'result.corrected' ? 'UNDO_AFTER_CORRECTION' : 'NOTHING_TO_UNDO';
      return err({ ...domainError(code), atIndex: index });
    }
    stack.pop();
  }
  return ok(stack);
}
