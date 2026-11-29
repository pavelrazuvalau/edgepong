import pino, { stdTimeFunctions, type LoggerOptions } from 'pino';
import type { Params } from 'nestjs-pino';
import type { AppConfig } from '../config/config.schema.js';
import { currentCorrelation } from './correlation-context.js';
import { FALLBACK_EVENTS, LOG_EVENTS } from './log-events.js';
import { REDACT_PATHS, sanitizeLogObject } from './redaction.js';

function levelValue(label: 'info' | 'warn' | 'error'): number {
  const value = pino.levels.values[label];
  if (value === undefined) throw new Error(`unknown pino level ${label}`);
  return value;
}

const INFO = levelValue('info');
const WARN = levelValue('warn');
const ERROR = levelValue('error');

/** Framework lines (those with a Nest `context`) have no explicit event; give them a fallback. */
function isFrameworkLine(merged: Record<string, unknown>): boolean {
  return merged['context'] !== undefined;
}

function fallbackEvent(level: number, correlation: object | undefined): string {
  if (level >= ERROR) return correlation ? LOG_EVENTS.requestFailed : FALLBACK_EVENTS.appError;
  return level >= WARN ? FALLBACK_EVENTS.appWarning : FALLBACK_EVENTS.appInfo;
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
    mixin(mergeObject, level) {
      const merged = mergeObject as Record<string, unknown>;
      const correlation = currentCorrelation();
      return {
        ...correlation,
        ...(isFrameworkLine(merged) && level >= INFO && merged['event'] === undefined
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
