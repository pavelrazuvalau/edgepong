import { TraceId } from '@edgepong/contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { runWithCorrelation } from './correlation-context.js';
import { LOG_EVENTS } from './log-events.js';
import { newRequestId } from './ids.js';

export const SLOW_REQUEST_MS = 500;

/** Slow means strictly more than SLOW_REQUEST_MS (docs/07 §2: > 500 ms at warn). */
export function completionLevel(durationMs: number): 'debug' | 'warn' {
  return durationMs > SLOW_REQUEST_MS ? 'warn' : 'debug';
}

type LogFn = (fields: object, msg: string) => void;
export interface RequestLogger {
  debug: LogFn;
  warn: LogFn;
}

/** Accepts the header only if it is a valid TraceId; anything else is dropped unlogged. */
export function parseTraceId(header: string | string[] | undefined): string | undefined {
  if (typeof header !== 'string') return undefined;
  const parsed = TraceId.safeParse(header);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Fastify hooks: open the correlation context for every request (so every log line inside it
 * carries `reqId`/`traceId`) and write one completion line per request.
 * Never logs headers, query strings, bodies or raw paths (paths can carry share tokens):
 * only the method, the matched route template and the status.
 */
export function registerCorrelation(
  fastify: FastifyInstance,
  logger: RequestLogger,
  elapsedMs: (reply: FastifyReply) => number = (reply) => reply.elapsedTime,
): void {
  fastify.addHook('onRequest', (request, _reply, done) => {
    const traceId = parseTraceId(request.headers['x-trace-id']);
    runWithCorrelation({ reqId: newRequestId(), ...(traceId ? { traceId } : {}) }, done);
  });

  fastify.addHook('onResponse', (request, reply, done) => {
    const durationMs = Math.round(elapsedMs(reply));
    const fields = {
      method: request.method,
      route: request.routeOptions.url ?? 'unmatched',
      status: reply.statusCode,
      durationMs,
    };
    if (completionLevel(durationMs) === 'warn') {
      logger.warn({ event: LOG_EVENTS.requestSlow, ...fields }, 'request slow');
    } else {
      logger.debug({ event: LOG_EVENTS.requestCompleted, ...fields }, 'request completed');
    }
    done();
  });
}
