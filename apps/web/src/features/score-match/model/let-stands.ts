import type { ScoreEvent } from '@edgepong/contracts';

/**
 * Whether a `let.called` in `log` stands, i.e. was not undone. Each `event.undone` removes the newest standing event
 * (the domain's `resolveUndos`); the session's log holds only events the core accepted, so every undo has one to
 * remove.
 */
export function letStands(log: readonly ScoreEvent[]): boolean {
  const standing: ScoreEvent['type'][] = [];
  for (const event of log) {
    if (event.type === 'event.undone') standing.pop();
    else standing.push(event.type);
  }
  return standing.includes('let.called');
}
