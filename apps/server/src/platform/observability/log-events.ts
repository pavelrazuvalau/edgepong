/**
 * Stable machine keys for log lines (docs/07 §1): `event` is for search and alerts, `msg` is free text
 * that may change. Values are lowercase dotted `area.action`.
 */
export const LOG_EVENTS = {
  serverStarted: 'server.started',
  requestCompleted: 'request.completed',
  requestSlow: 'request.slow',
  requestFailed: 'request.failed',
  /** Fallbacks for info/warn/error lines written by framework code without an explicit event. */
  appInfo: 'app.info',
  appWarning: 'app.warning',
  appError: 'app.error',
} as const;

export type LogEvent = (typeof LOG_EVENTS)[keyof typeof LOG_EVENTS];
