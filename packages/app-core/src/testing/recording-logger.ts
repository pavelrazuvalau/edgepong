import type { CoreLogger, LogEvent, LogFields } from '../shared/logger.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogLine {
  readonly level: LogLevel;
  readonly event: LogEvent;
  readonly fields: LogFields;
}

/** A `CoreLogger` that keeps every line for assertions. */
export class RecordingLogger implements CoreLogger {
  readonly #lines: LogLine[] = [];

  get lines(): readonly LogLine[] {
    return this.#lines;
  }

  debug(event: LogEvent, fields: LogFields): void {
    this.#lines.push({ level: 'debug', event, fields });
  }

  info(event: LogEvent, fields: LogFields): void {
    this.#lines.push({ level: 'info', event, fields });
  }

  warn(event: LogEvent, fields: LogFields): void {
    this.#lines.push({ level: 'warn', event, fields });
  }

  error(event: LogEvent, fields: LogFields): void {
    this.#lines.push({ level: 'error', event, fields });
  }
}

/** A `CoreLogger` that drops everything. */
export const noopLogger: CoreLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
