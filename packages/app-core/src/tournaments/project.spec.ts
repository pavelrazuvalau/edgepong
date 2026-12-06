import { describe, expect, it } from 'vitest';
import { StorageError } from '../shared/storage-error.js';
import { projectionCorrupted, projectionRefusal } from './project.js';

const T = '00000000-0001-7000-8000-0000000000aa';

describe('projectionRefusal: why the read path refused a stored tournament', () => {
  it("names the domain's code of a projection the domain refused", () => {
    const thrown = projectionCorrupted(T, {
      code: 'UNKNOWN_FIXTURE',
      details: { fixtureId: 'ko-r9-m9' },
    } as Parameters<typeof projectionCorrupted>[1]);
    expect(projectionRefusal(thrown)).toBe('UNKNOWN_FIXTURE');
  });

  it('names invalid-record for a stored record the projection cannot use', () => {
    const thrown = new StorageError('STORAGE_CORRUPTED', {
      kind: 'match',
      id: T,
      reason: 'invalid-record',
    });
    expect(projectionRefusal(thrown)).toBe('invalid-record');
  });

  it('is undefined for anything else: another reason, another code, not a StorageError', () => {
    const dangling = { kind: 'match', id: T, reason: 'dangling-reference' } as const;
    expect(projectionRefusal(new StorageError('STORAGE_CORRUPTED', dangling))).toBeUndefined();
    const closed = new StorageError('STORAGE_UNAVAILABLE', { reason: 'closed' });
    expect(projectionRefusal(closed)).toBeUndefined();
    expect(projectionRefusal(new TypeError('bug'))).toBeUndefined();
  });
});
