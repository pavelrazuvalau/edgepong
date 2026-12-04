import type { MatchId } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { appError } from '../shared/app-core-error.js';
import { BO1 } from '../testing/match-fixtures.js';
import { foldBatch } from './fold-batch.js';

const match = { id: 'm' as MatchId, rules: BO1 };
const fresh = (...types: ('let.called' | 'event.undone')[]) =>
  types.map((type, index) => ({ eventId: `e${index}`, event: { type }, index }));

describe('foldBatch on a live match whose stored log lacks match.started', () => {
  it('rejects the first fresh event the domain refuses', () => {
    expect(foldBatch(match, [], fresh('let.called'))).toEqual({
      ok: false,
      error: appError('EVENT_REJECTED', { reason: 'MATCH_NOT_STARTED', atIndex: 0 }),
    });
  });

  it('throws STORAGE_CORRUPTED when the log folds to not-started', () => {
    expect(() => foldBatch(match, [], fresh('let.called', 'event.undone'))).toThrow(
      expect.objectContaining({ code: 'STORAGE_CORRUPTED' }) as Error,
    );
  });
});
