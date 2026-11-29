import type { ErrorCode } from '@edgepong/contracts';

/**
 * An expected failure with a stable catalog code (docs/07 §4). The message is returned to the client
 * and logged: it must never contain secrets or internal detail. Put the underlying error in `cause`.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AppError';
  }
}
