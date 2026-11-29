import { stdTimeFunctions, type LoggerOptions } from 'pino';
import type { Params } from 'nestjs-pino';
import type { AppConfig } from '../config/config.schema.js';
import { currentCorrelation } from './correlation-context.js';
import { LOG_EVENTS } from './log-events.js';
import { REDACT_PATHS, sanitizeLogObject } from './redaction.js';

const INFO = 30;
const WARN = 40;
const ERROR = 50;

/** Lines written by framework code (Nest, libraries) have no explicit event; give them a catalog fallback. */
function fallbackEvent(level: number, correlation: object | undefined): string {
  if (level >= ERROR) return correlation ? LOG_EVENTS.requestFailed : LOG_EVENTS.appError;
  return level >= WARN ? LOG_EVENTS.appWarning : LOG_EVENTS.appInfo;
}

/** The only request fields that may appear on a log line: no headers, no query string, no body. */
export function serializeRequest(req: { method?: string }): { method: string | undefined } {
  return { method: req.method };
}

export function buildPinoOptions(config: AppConfig): LoggerOptions {
  return {
    level: config.logLevel,
    base: { app: { version: config.appVersion, commit: config.appCommit } },
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }), log: sanitizeLogObject },
    redact: [...REDACT_PATHS],
    serializers: { req: serializeRequest },
    mixin(merged, level) {
      const correlation = currentCorrelation();
      return {
        ...correlation,
        ...(level >= INFO && (merged as Record<string, unknown>)['event'] === undefined
          ? { event: fallbackEvent(level, correlation) }
          : {}),
      };
    },
  };
}

export function buildLoggerOptions(config: AppConfig, stream?: NodeJS.WritableStream): Params {
  const options = { ...buildPinoOptions(config), autoLogging: false };
  return { pinoHttp: stream ? [options, stream] : options };
}
