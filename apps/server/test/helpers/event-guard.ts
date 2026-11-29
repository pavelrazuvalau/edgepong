import { LOG_EVENTS } from '../../src/platform/observability/log-events.js';
import type { LogLine } from './log-lines.js';

const LEVELS_FROM_INFO = new Set(['info', 'warn', 'error', 'fatal']);
const EXPLICIT: readonly unknown[] = Object.values(LOG_EVENTS);

/**
 * Lines written by our own code (info and above, no Nest `context`) must carry an explicit event from
 * LOG_EVENTS. Framework lines (with a `context`) get a fallback event and are not checked here.
 * Returns the offending lines; empty means the guard passes.
 */
export function linesMissingExplicitEvent(lines: readonly LogLine[]): LogLine[] {
  return lines.filter(
    (line) =>
      LEVELS_FROM_INFO.has(String(line['level'])) &&
      line['context'] === undefined &&
      !EXPLICIT.includes(line['event']),
  );
}
