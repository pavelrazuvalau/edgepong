import { err, ok, type Result } from '@edgepong/domain';
import type { z } from 'zod';
import {
  logLevelSchema,
  parsePublicOrigin,
  parseTrustProxy,
  portSchema,
  type AppConfig,
} from './config.schema.js';

type Env = Readonly<Record<string, string | undefined>>;

function parseWith<T>(
  schema: z.ZodType<T>,
  raw: string | undefined,
  fallback: T,
): Result<T, string> {
  if (raw === undefined || raw.trim() === '') return ok(fallback);
  const parsed = schema.safeParse(raw.trim());
  return parsed.success ? ok(parsed.data) : err(parsed.error.issues[0]?.message ?? 'invalid value');
}

function text(raw: string | undefined, fallback: string): string {
  const value = raw?.trim();
  return value ? value : fallback;
}

/** Validates the process environment; returns ALL problems at once (docs/07 startup rules). */
export function loadConfig(env: Env): Result<AppConfig, string[]> {
  const origin = parsePublicOrigin(env['PUBLIC_ORIGIN']);
  const trustProxy = parseTrustProxy(env['TRUST_PROXY']);
  const port = parseWith(portSchema, env['PORT'], 3000);
  const logLevel = parseWith(logLevelSchema, env['LOG_LEVEL'], 'info');

  const problems = [origin, trustProxy, port, logLevel].flatMap((r) => (r.ok ? [] : [r.error]));
  if (!origin.ok || !trustProxy.ok || !port.ok || !logLevel.ok) return err(problems);

  return ok({
    publicOrigin: origin.value.origin,
    isHttps: origin.value.isHttps,
    trustProxy: trustProxy.value,
    dataDir: text(env['DATA_DIR'], '/data'),
    port: port.value,
    logLevel: logLevel.value,
    appVersion: text(env['APP_VERSION'], '0.0.0+dev'),
    appCommit: text(env['APP_COMMIT'], 'unknown'),
  });
}
