import { describe, expect, it } from 'vitest';
import { IsoDate } from './iso-date.js';

describe('IsoDate', () => {
  it.each([
    ['a plain day', '2026-12-05'],
    ['the first day of the year', '2026-01-01'],
    ['the last day of the year', '2026-12-31'],
    ['Feb 29 of a leap year', '2028-02-29'],
    ['Feb 29 of a 400-year leap year', '2000-02-29'],
    ['Apr 30', '2026-04-30'],
  ])('accepts %s', (_name, value) => {
    expect(IsoDate.safeParse(value).success).toBe(true);
  });

  it.each([
    ['Feb 29 of a common year', '2026-02-29'],
    ['Feb 29 of a century that is not a leap year', '2100-02-29'],
    ['Feb 30', '2028-02-30'],
    ['Apr 31', '2026-04-31'],
    ['month 13', '2026-13-01'],
    ['month 00', '2026-00-10'],
    ['day 00', '2026-01-00'],
    ['day 32', '2026-01-32'],
    ['no day', '2026-13'],
    ['a word', 'tomorrow'],
    ['a time', '2026-12-05T10:00'],
    ['one-digit month', '2026-1-05'],
    ['a number', 20261205],
  ])('rejects %s', (_name, value) => {
    expect(IsoDate.safeParse(value).success).toBe(false);
  });
});
