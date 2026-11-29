import { stdTimeFunctions, type LoggerOptions } from 'pino';
import type { Params } from 'nestjs-pino';
import type { AppConfig } from '../config/config.schema.js';
import { currentCorrelation } from './correlation-context.js';
import { REDACT_PATHS } from './redaction.js';

/** The only request fields that may appear on a log line: no headers, no query string, no body. */
export function serializeRequest(req: { method?: string }): { method: string | undefined } {
  return { method: req.method };
}

export function buildPinoOptions(config: AppConfig): LoggerOptions {
  return {
    level: config.logLevel,
    base: { app: { version: config.appVersion, commit: config.appCommit } },
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    redact: [...REDACT_PATHS],
    serializers: { req: serializeRequest },
    mixin() {
      const correlation = currentCorrelation();
      return correlation ? { ...correlation } : {};
    },
  };
}

export function buildLoggerOptions(config: AppConfig, stream?: NodeJS.WritableStream): Params {
  const options = { ...buildPinoOptions(config), autoLogging: false };
  return { pinoHttp: stream ? [options, stream] : options };
}
