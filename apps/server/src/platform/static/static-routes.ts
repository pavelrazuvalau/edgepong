import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { LOG_EVENTS } from '../observability/log-events.js';
import { cacheControlFor } from './cache-policy.js';

export type FallbackTarget = 'api' | 'asset' | 'display' | 'index';

/** Lowercased, percent-decoded, duplicate slashes collapsed: for the `/api` check only. */
function normalizedPathname(url: string): string | undefined {
  const raw = url.split('?', 1)[0] ?? '';
  try {
    return decodeURIComponent(raw)
      .toLowerCase()
      .replace(/\/{2,}/g, '/');
  } catch {
    return undefined; // invalid encoding: not an API call we can recognise
  }
}

/** Decides what an unknown path gets, from the pathname only (query stripped), never route patterns. */
export function classifyUnknownPath(method: string, url: string): FallbackTarget {
  const pathname = normalizedPathname(url);
  if (pathname === undefined) return method === 'GET' || method === 'HEAD' ? 'index' : 'api';
  if (pathname === '/api' || pathname.startsWith('/api/')) return 'api';
  if (method !== 'GET' && method !== 'HEAD') return 'api';
  if (pathname.startsWith('/assets/')) return 'asset';
  if (pathname === '/display' || pathname.startsWith('/display/')) return 'display';
  return 'index';
}

/**
 * Serves the built web client and the SPA/scoreboard fallback. Must run before `app.init()`.
 * The fallback is an `onRequest` hook gated on `request.is404` (no route matched): SPA paths are
 * answered here, `/api` and non-GET/HEAD requests fall through untouched to Nest's own not-found
 * handler, which raises NotFoundException into AppExceptionFilter (JSON NOT_FOUND). Skipped with
 * a warning when the web root does not exist (API-only runs and tests).
 */
export async function registerStatic(
  fastify: FastifyInstance,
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
  fastify.addHook('onRequest', async (request, reply) => {
    if (!request.is404) return;
    switch (classifyUnknownPath(request.method, request.url)) {
      case 'api':
        return;
      case 'asset':
        return reply.code(404).type('text/plain; charset=utf-8').send('Not found');
      case 'display':
        return reply.sendFile('display.html');
      case 'index':
        return reply.sendFile('index.html');
    }
  });
}
