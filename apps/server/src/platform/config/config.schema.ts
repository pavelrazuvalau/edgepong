import { isIP } from 'node:net';
import { err, ok, type Result } from '@edgepong/domain';
import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;

export interface AppConfig {
  publicOrigin: string;
  isHttps: boolean;
  trustProxy: readonly string[];
  dataDir: string;
  port: number;
  logLevel: (typeof LOG_LEVELS)[number];
  appVersion: string;
  appCommit: string;
}

export const portSchema = z
  .string()
  .regex(/^\d+$/, 'PORT must be an integer between 1 and 65535')
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(1, 'PORT must be an integer between 1 and 65535')
      .max(65535, 'PORT must be an integer between 1 and 65535'),
  );

export const logLevelSchema = z.enum(LOG_LEVELS, {
  error: () => `LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`,
});

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

function hasExtras(url: URL, raw: string): boolean {
  return (
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    raw.endsWith('?') ||
    raw.endsWith('#') ||
    url.username !== '' ||
    url.password !== ''
  );
}

export function parsePublicOrigin(
  raw: string | undefined,
): Result<{ origin: string; isHttps: boolean }, string> {
  const value = raw?.trim();
  if (!value) return err('PUBLIC_ORIGIN is required');
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (!url) return err('PUBLIC_ORIGIN must be a valid URL');
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return err('PUBLIC_ORIGIN must use http or https');
  }
  if (hasExtras(url, value)) {
    return err('PUBLIC_ORIGIN must be a bare origin without credentials, path, query or hash');
  }
  const isHttps = url.protocol === 'https:';
  if (!isHttps && !LOCAL_HOSTS.has(url.hostname)) {
    return err('PUBLIC_ORIGIN must use https unless the host is localhost');
  }
  return ok({ origin: url.origin, isHttps });
}

function isTrustedEntry(entry: string): boolean {
  const [address = '', prefix, ...rest] = entry.split('/');
  const family = isIP(address);
  if (family === 0 || rest.length > 0) return false;
  if (prefix === undefined) return true;
  const max = family === 4 ? 32 : 128;
  return /^\d+$/.test(prefix) && Number(prefix) <= max;
}

export function parseTrustProxy(raw: string | undefined): Result<string[], string> {
  const entries = (raw ?? '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e !== '');
  const bad = entries.filter((e) => !isTrustedEntry(e));
  if (bad.length > 0) {
    return err(
      `TRUST_PROXY must be a comma-separated list of IPs or CIDRs (invalid: ${bad.join(', ')})`,
    );
  }
  return ok(entries);
}
