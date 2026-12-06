import { describe, expect, it } from 'vitest';
import { countsForRating } from './ratability.js';

const played = { kind: 'played', winner: 'A', games: [[11, 3]] } as const;
const counting = { rated: true, deletedAt: null, outcome: played, status: 'finished' } as const;

describe('countsForRating (spec 4a §5.3, 4b §4.1)', () => {
  it('counts a rated, kept match with a ratable outcome', () => {
    expect(countsForRating(counting)).toBe(true);
  });

  it.each([
    ['friendly', { rated: false }],
    ['deleted', { deletedAt: 5 }],
    ['without an outcome', { outcome: null, status: 'abandoned' }],
    ['with an unratable outcome', { outcome: { kind: 'walkover', winner: 'A' } }],
    ['voided, its outcome kept', { status: 'voided' }],
  ] as const)('does not count a match %s', (_, patch) => {
    expect(countsForRating({ ...counting, ...patch })).toBe(false);
  });
});
