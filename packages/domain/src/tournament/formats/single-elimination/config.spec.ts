import { describe, expect, it } from 'vitest';
import { validateKnockoutConfig } from './config.js';

describe('validateKnockoutConfig', () => {
  it.each([
    [true, 11],
    [false, 21],
  ])('accepts thirdPlace %s, %i-point games into a fresh object', (thirdPlace, pointsPerGame) => {
    const input = { thirdPlace, pointsPerGame, extra: 1 };
    const res = validateKnockoutConfig(input);
    expect(res).toEqual({ ok: true, value: { thirdPlace, pointsPerGame } });
    expect(res.ok && res.value).not.toBe(input);
  });

  it.each([
    ['null', null, 'config'],
    ['a number', 3, 'config'],
    ['missing thirdPlace', { pointsPerGame: 11 }, 'thirdPlace'],
    ['non-boolean thirdPlace', { thirdPlace: 'yes', pointsPerGame: 11 }, 'thirdPlace'],
    ['missing pointsPerGame', { thirdPlace: true }, 'pointsPerGame'],
    ['bad pointsPerGame', { thirdPlace: true, pointsPerGame: 15 }, 'pointsPerGame'],
  ])('rejects %s', (_, input, field) => {
    expect(validateKnockoutConfig(input)).toEqual({
      ok: false,
      error: { code: 'CONFIG_INVALID', details: { field } },
    });
  });
});
