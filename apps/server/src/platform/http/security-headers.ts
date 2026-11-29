import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/config.schema.js';

/** docs/04 §6 (XSS): the e2e asserts this exact string. */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types edgepong";

/** Derived only from config (PUBLIC_ORIGIN), never from the request's Host or X-Forwarded-Proto. */
export function securityHeaders(config: AppConfig): Readonly<Record<string, string>> {
  return Object.freeze({
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...(config.isHttps ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
  });
}

/** `onSend` runs for every response: handler results, error bodies, 404s and (later) static files. */
export function registerSecurityHeaders(fastify: FastifyInstance, config: AppConfig): void {
  const headers = securityHeaders(config);
  fastify.addHook('onSend', (_request, reply, payload, done) => {
    void reply.headers(headers);
    done(null, payload);
  });
}
