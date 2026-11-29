import type { AppConfig } from '../config/config.schema.js';

/** Origins of the Capacitor shells (docs/04 §4.0), always allowed besides the public origin. */
const CAPACITOR_ORIGINS: readonly string[] = ['https://localhost', 'capacitor://localhost'];

/**
 * WS upgrade Origin policy. A missing Origin (non-browser clients) is allowed: browsers always send
 * one, and the device-key auth, not the origin, authenticates the caller.
 */
export function isAllowedOrigin(origin: string | undefined, config: AppConfig): boolean {
  if (origin === undefined) return true;
  return origin === config.publicOrigin || CAPACITOR_ORIGINS.includes(origin);
}

/** Scheme and host only, safe to log; anything unparsable is reported as `invalid`. */
export function originForLog(origin: string): string {
  try {
    const url = new URL(origin);
    return `${url.protocol}//${url.host}`;
  } catch {
    return 'invalid';
  }
}
