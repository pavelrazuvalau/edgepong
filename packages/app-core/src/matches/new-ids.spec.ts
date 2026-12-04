import { describe, expect, it } from 'vitest';
import { newEventId, newEventRecordId, newMatchId } from './new-ids.js';

describe('match ids', () => {
  it('rejects an IdGenerator that does not return a UUID v7', () => {
    const deps = { ids: { next: () => 'not-a-uuid' } };
    for (const make of [newMatchId, newEventId, newEventRecordId]) {
      expect(() => make(deps)).toThrow(TypeError);
    }
  });
});
