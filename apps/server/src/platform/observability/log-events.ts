/**
 * Stable machine keys for log lines (docs/07 §1): `event` is for search and alerts, `msg` is free text
 * that may change. Values are lowercase dotted `area.action`.
 */
export const LOG_EVENTS = {
  serverStarted: 'server.started',
  requestCompleted: 'request.completed',
  requestSlow: 'request.slow',
  requestFailed: 'request.failed',
  requestRejected: 'request.rejected',
  migrationApplied: 'migration.applied',
  datadirNotWritable: 'datadir.not_writable',
  migrationFailed: 'migration.failed',
  readinessFailed: 'readiness.failed',
  readinessRecovered: 'readiness.recovered',
  staticDisabled: 'static.disabled',
  wsConnected: 'ws.connected',
  wsDisconnected: 'ws.disconnected',
  wsMessageRejected: 'ws.message.rejected',
  wsUpgradeRejected: 'ws.upgrade.rejected',
  wsHandlerFailed: 'ws.handler.failed',
} as const;

/**
 * Fallbacks for framework (Nest `context`) lines written without an explicit event. Our own code
 * never uses these: lines without a `context` must carry an event from LOG_EVENTS (tested).
 */
export const FALLBACK_EVENTS = {
  appInfo: 'app.info',
  appWarning: 'app.warning',
  appError: 'app.error',
} as const;

export type LogEvent = (typeof LOG_EVENTS)[keyof typeof LOG_EVENTS];
