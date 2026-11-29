export const REDACTED = '[Redacted]';
export const TRUNCATED = '[Truncated]';

/** Hard cap on how deep a log object is walked; anything below is replaced by TRUNCATED. */
export const MAX_REDACTION_DEPTH = 10;

/** Field names that must never reach a log line (docs/07 §4), matched case-insensitively at any depth. */
export const SECRET_KEYS: readonly string[] = [
  'inviteCode',
  'code',
  'session',
  'token',
  'displayToken',
  'shareToken',
  'nonce',
  'signature',
  'publicKey',
  'privateKey',
  'recoveryKey',
  'recoveryFile',
  'passphrase',
  'authorization',
  'cookie',
  'set-cookie',
];

/** pino `redact` paths for request/response parts that are never logged anyway (second line of defense). */
export const REDACT_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body',
  'res.headers["set-cookie"]',
];

const SECRET_SET = new Set(SECRET_KEYS.map((key) => key.toLowerCase()));
const URL_KEYS = new Set(['url', 'path']);
/** `code` is a legitimate error code on errors (docs/07 §1 `err.code`), a secret everywhere else. */
const ERROR_CODE_KEY = 'code';

function stripQuery(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

function isOpaque(value: object): boolean {
  return value instanceof Date || value instanceof RegExp || ArrayBuffer.isView(value);
}

function sanitizeEntry(key: string, value: unknown, inError: boolean, depth: number): unknown {
  const lower = key.toLowerCase();
  const isSecret = SECRET_SET.has(lower) && !(inError && lower === ERROR_CODE_KEY);
  if (isSecret) return REDACTED;
  if (URL_KEYS.has(lower) && typeof value === 'string') return stripQuery(value);
  return walk(value, depth + 1, inError || key === 'err' || key === 'cause');
}

function cloneError(error: Error): Error {
  const clone = Object.create(Object.getPrototypeOf(error) as object) as Error;
  // V8's `stack` may be an accessor bound to the original error; copy its value instead.
  Object.defineProperty(clone, 'stack', { value: error.stack, writable: true, configurable: true });
  for (const name of Object.getOwnPropertyNames(error)) {
    if (name === 'stack') continue;
    Object.defineProperty(
      clone,
      name,
      Object.getOwnPropertyDescriptor(error, name) as PropertyDescriptor,
    );
  }
  return clone;
}

function sanitizeError(error: Error, depth: number): Error {
  const clone = cloneError(error);
  for (const name of Object.getOwnPropertyNames(clone)) {
    if (name === 'message' || name === 'stack' || name === 'name') continue;
    const descriptor = Object.getOwnPropertyDescriptor(clone, name) as PropertyDescriptor;
    if (!('value' in descriptor)) continue;
    Object.defineProperty(clone, name, {
      ...descriptor,
      value: sanitizeEntry(name, descriptor.value, true, depth),
    });
  }
  return clone;
}

function walk(value: unknown, depth: number, inError: boolean): unknown {
  if (typeof value !== 'object' || value === null || isOpaque(value)) return value;
  if (depth > MAX_REDACTION_DEPTH) return TRUNCATED;
  if (Array.isArray(value)) return value.map((item: unknown) => walk(item, depth + 1, inError));
  if (value instanceof Error) return sanitizeError(value, depth);
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value))
    out[key] = sanitizeEntry(key, entry, inError, depth);
  return out;
}

/**
 * Guarantees (docs/07 §4): values of secret KEYS are replaced at any depth up to MAX_REDACTION_DEPTH
 * (arrays, plain objects and Error cause chains included), `url`/`path` strings lose query and fragment,
 * deeper structure is truncated. It does NOT scrub free text: never interpolate secrets into messages.
 */
export function sanitizeLogObject(object: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(object))
    result[key] = sanitizeEntry(key, value, false, 0);
  return result;
}
