import { describe, expect, it } from 'vitest';
import { cn } from '../lib/utils';
import { FOCUS_RING, FOCUS_RING_INSET } from './surface';

describe('FOCUS_RING_INSET', () => {
  it.each(['page', 'table'] as const)('%s: keeps a negative offset after merging', (surface) => {
    const merged = cn('base', FOCUS_RING_INSET[surface]);
    expect(merged).toContain('focus-visible:-outline-offset-4');
    expect(merged).not.toContain('focus-visible:outline-offset-2');
  });

  it('has the same colour as the outside ring', () => {
    for (const surface of ['page', 'table'] as const) {
      const colour = (s: string) => s.match(/focus-visible:outline-(?!2|offset)\S+/)?.[0];
      expect(colour(FOCUS_RING_INSET[surface])).toBe(colour(FOCUS_RING[surface]));
    }
  });
});
