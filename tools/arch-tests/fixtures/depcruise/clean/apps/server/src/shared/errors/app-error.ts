import type { ErrorCode } from '@edgepong/contracts';
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}
