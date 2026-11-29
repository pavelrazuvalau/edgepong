import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { LOG_EVENTS } from '../observability/log-events.js';
import { cacheControlFor } from './cache-policy.js';

type NotFoundHandler = (request: FastifyRequest, reply: FastifyReply) => unknown;

export type FallbackTarget = 'api' | 'asset' | 'display' | 'index';

/** Decides what an unknown path gets, from the pathname only (query stripped), never route patterns. */
export function classifyUnknownPath(method: string, url: string): FallbackTarget {
  const pathname = url.split('?', 1)[0] ?? '';
  if (pathname === '/api' || pathname.startsWith('/api/')) return 'api';
  if (method !== 'GET' && method !== 'HEAD') return 'api';
  if (pathname.startsWith('/assets/')) return 'asset';
  if (pathname === '/display' || pathname.startsWith('/display/')) return 'display';
  return 'index';
}

/**
 * Serves the built web client and the SPA/scoreboard fallback. Must run before `app.init()`:
 * Nest installs its own not-found handler (which raises NotFoundException into AppExceptionFilter)
 * during init, and Fastify allows only one, so ours wraps it: SPA paths are answered here and
 * everything else is delegated to Nest's handler unchanged. Skipped with a warning when the web
 * root does not exist (API-only runs and tests).
 */
export async function registerStatic(
  fastify: FastifyInstance,
  setNotFoundHandler: (wrap: (nest: NotFoundHandler) => NotFoundHandler) => void,
  webRoot: string,
  logger: { warn(fields: object, message: string): void },
): Promise<void> {
  if (!existsSync(webRoot)) {
    logger.warn(
      { event: LOG_EVENTS.staticDisabled, webRoot },
      'web root not found, static serving disabled',
    );
    return;
  }
  await fastify.register(fastifyStatic, {
    root: webRoot,
    wildcard: false,
    cacheControl: false,
    setHeaders: (reply, path) => {
      void reply.header('Cache-Control', cacheControlFor(relative(webRoot, path)));
    },
  });
  setNotFoundHandler((nest) => (request, reply) => {
    switch (classifyUnknownPath(request.method, request.url)) {
      case 'api':
        return nest(request, reply);
      case 'asset':
        return reply.code(404).type('text/plain; charset=utf-8').send('Not found');
      case 'display':
        return reply.sendFile('display.html');
      case 'index':
        return reply.sendFile('index.html');
    }
  });
}
