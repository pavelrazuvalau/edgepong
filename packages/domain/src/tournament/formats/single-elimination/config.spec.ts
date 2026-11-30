import { describe, expect, it } from 'vitest';
import { validateKnockoutConfig } from './config.js';

describe('validateKnockoutConfig', () => {
  it.each([true, false])('accepts thirdPlace %s into a fresh object', (thirdPlace) => {
    const input = { thirdPlace, extra: 1 };
    const res = validateKnockoutConfig(input);
    expect(res).toEqual({ ok: true, value: { thirdPlace } });
    expect(res.ok && res.value).not.toBe(input);
  });

  it.each([
    ['null', null, 'config'],
    ['a number', 3, 'config'],
    ['missing thirdPlace', {}, 'thirdPlace'],
    ['non-boolean thirdPlace', { thirdPlace: 'yes' }, 'thirdPlace'],
  ])('rejects %s', (_, input, field) => {
    expect(validateKnockoutConfig(input)).toEqual({
      ok: false,
      error: { code: 'CONFIG_INVALID', details: { field } },
    });
  });
});
