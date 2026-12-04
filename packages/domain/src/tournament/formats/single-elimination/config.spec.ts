import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchRules } from '../../../scoring/index.js';
import { validateKnockoutConfig } from './config.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});
const legacy: MatchRules = { ...ittf(2), pointsPerGame: 21, servesPerTurn: 5 };

describe('validateKnockoutConfig', () => {
  it.each([
    [true, ittf(3)],
    [false, legacy],
  ])('accepts thirdPlace %s with rules %j into a fresh object', (thirdPlace, rules) => {
    const input = { thirdPlace, rules: { ...rules, extra: 1 }, extra: 1 };
    const res = validateKnockoutConfig(input);
    expect(res).toEqual({ ok: true, value: { thirdPlace, rules } });
    expect(res.ok && res.value).not.toBe(input);
    expect(res.ok && res.value.rules).not.toBe(input.rules);
  });

  it.each([
    ['null', null, 'config'],
    ['a number', 3, 'config'],
    ['missing thirdPlace', { rules: ittf(2) }, 'thirdPlace'],
    ['non-boolean thirdPlace', { thirdPlace: 'yes', rules: ittf(2) }, 'thirdPlace'],
    ['missing rules', { thirdPlace: true }, 'rules'],
    ['old loose pointsPerGame only', { thirdPlace: true, pointsPerGame: 11 }, 'rules'],
    [
      'bad pointsPerGame',
      { thirdPlace: true, rules: { ...ittf(2), pointsPerGame: 15 } },
      'rules.pointsPerGame',
    ],
    ['bad gamesToWin', { thirdPlace: true, rules: ittf(0 as GamesToWin) }, 'rules.gamesToWin'],
  ])('rejects %s', (_, input, field) => {
    expect(validateKnockoutConfig(input)).toEqual({
      ok: false,
      error: { code: 'CONFIG_INVALID', details: { field } },
    });
  });
});
