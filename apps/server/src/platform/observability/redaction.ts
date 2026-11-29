/** Field names that must never reach a log line (docs/07 §4). */
const SECRET_FIELDS = [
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
] as const;

/** pino `*` matches exactly one level, so a field is covered at nesting depth 0 up to this. */
const MAX_DEPTH = 4;

const secretPaths = SECRET_FIELDS.flatMap((field) =>
  Array.from({ length: MAX_DEPTH }, (_, depth) =>
    [...Array<string>(depth).fill('*'), field].join('.'),
  ),
);

/**
 * pino `redact` paths. Secret fields are covered at the top level and under up to
 * three levels of nesting (`*.x`, `*.*.x`, `*.*.*.x`); headers and bodies are covered explicitly.
 * Request bodies are never serialized at all; `req.body` is redacted as a second line of defense.
 */
export const REDACT_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body',
  'res.headers["set-cookie"]',
  'headers.authorization',
  'headers.cookie',
  '*.headers.authorization',
  '*.headers.cookie',
  ...secretPaths,
];
