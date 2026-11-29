import { describe, expect, it } from 'vitest';
import type { EntryId } from '../ids.js';
import { seedManual } from './manual.js';

const id = (s: string): EntryId => s as EntryId;

describe('seedManual', () => {
  it('assigns seeds 1..n in the given order', () => {
    expect(seedManual([id('x'), id('y'), id('z')])).toEqual({
      ok: true,
      value: [
        { entryId: 'x', seed: 1 },
        { entryId: 'y', seed: 2 },
        { entryId: 'z', seed: 3 },
      ],
    });
  });

  it('rejects a duplicate id with ENTRIES_INVALID', () => {
    expect(seedManual([id('x'), id('y'), id('x')])).toEqual({
      ok: false,
      error: { code: 'ENTRIES_INVALID', details: { entryId: 'x' } },
    });
  });
});
