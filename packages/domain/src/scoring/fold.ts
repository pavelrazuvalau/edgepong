import { err, ok, type Result } from '../shared/result.js';
import type { ScoreEvent, ScoringError } from './events.js';
import { initialFoldState, toMatchState, type FoldState } from './fold-state.js';
import { handlers, type Handler } from './handlers/index.js';
import { requireNotSuspended } from './handlers/guards.js';
import { resolveUndos } from './undo.js';
import type { MatchRules } from './rules.js';
import type { MatchState } from './state.js';

/** Looks the handler up by `type`; `event.undone` never reaches the fold, so a miss is a programming error. */
function handlerFor(event: ScoreEvent): Handler<ScoreEvent> {
  const byType = handlers as Readonly<Partial<Record<ScoreEvent['type'], Handler<ScoreEvent>>>>;
  const handler = byType[event.type];
  if (handler === undefined) throw new Error(`No scoring handler for ${event.type}`);
  return handler;
}

/**
 * Folds the event log from an empty state; the first rejected event stops the fold. Undos are
 * resolved over the whole log before folding: this is designed for validating one appended event
 * against a valid stored log, so an invalid event that is later undone is not reported.
 */
export function foldMatch(
  rules: MatchRules,
  events: readonly ScoreEvent[],
): Result<MatchState, ScoringError> {
  const resolved = resolveUndos(events);
  if (!resolved.ok) return resolved;
  let state: FoldState = initialFoldState(rules);
  for (const { event, index } of resolved.value) {
    const gate = requireNotSuspended(state, event.type);
    if (!gate.ok) return err({ ...gate.error, atIndex: index });
    const next = handlerFor(event)(state, event, rules);
    if (!next.ok) return err({ ...next.error, atIndex: index });
    state = next.value;
  }
  return ok(toMatchState(state));
}
