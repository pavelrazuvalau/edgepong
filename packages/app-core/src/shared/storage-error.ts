import type { ErrorCode } from '@edgepong/contracts';

export type StorageErrorCode = Extract<ErrorCode, `STORAGE_${string}`>;
export type StorageErrorDetails = Readonly<Record<string, string | number>>;

/**
 * An infrastructure failure of a store: thrown, never returned, never caught by the core (spec 4a §4.2). The
 * client and the server's exception filter map `code` to the catalog. `options.cause` keeps the original error.
 */
export class StorageError extends Error {
  override readonly name = 'StorageError';
  readonly code: StorageErrorCode;
  readonly details: StorageErrorDetails;

  constructor(code: StorageErrorCode, details: StorageErrorDetails, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
    this.details = details;
  }
}
