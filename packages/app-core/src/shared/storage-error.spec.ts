import { describe, expect, it } from 'vitest';
import { StorageError } from './storage-error.js';

describe('StorageError', () => {
  it('carries its catalog code, details and cause', () => {
    const cause = new Error('quota');
    const error = new StorageError('STORAGE_UNAVAILABLE', { reason: 'blocked' }, { cause });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: 'StorageError',
      message: 'STORAGE_UNAVAILABLE',
      code: 'STORAGE_UNAVAILABLE',
      details: { reason: 'blocked' },
      cause,
    });
  });
});
