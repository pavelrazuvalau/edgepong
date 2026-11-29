import type { LoggerService } from '@nestjs/common';

/** Nest bootstrap chatter: useful when debugging startup, noise at info. */
const FRAMEWORK_CONTEXTS: ReadonlySet<string> = new Set([
  'InstanceLoader',
  'RoutesResolver',
  'RouterExplorer',
  'NestFactory',
  'NestApplication',
]);

type Args = [message: unknown, ...optionalParams: unknown[]];

/** Wraps the pino-backed Nest logger and demotes framework lifecycle lines from info to debug. */
export class FrameworkQuietLogger implements LoggerService {
  constructor(private readonly inner: LoggerService) {}

  log(...args: Args): void {
    const context = args.at(-1);
    if (typeof context === 'string' && FRAMEWORK_CONTEXTS.has(context) && this.inner.debug) {
      this.inner.debug(...args);
      return;
    }
    this.inner.log(...args);
  }

  error(...args: Args): void {
    this.inner.error(...args);
  }

  warn(...args: Args): void {
    this.inner.warn(...args);
  }

  debug(...args: Args): void {
    this.inner.debug?.(...args);
  }

  verbose(...args: Args): void {
    this.inner.verbose?.(...args);
  }

  fatal(...args: Args): void {
    this.inner.fatal?.(...args);
  }
}
