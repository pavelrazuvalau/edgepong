import { describe, expect, it } from 'vitest';
import { err, ok } from '../shared/result.js';
import { scoringPresets, thresholds, validateRules, type MatchRules } from './rules.js';

const ittf3: MatchRules = {
  gamesToWin: 3,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};

describe('thresholds', () => {
  it('derives 11-point thresholds', () => {
    expect(thresholds(ittf3)).toEqual({ deuceAt: 10, endsSwapAt: 5, expediteMaxTotal: 18 });
  });

  it('derives 21-point thresholds', () => {
    const rules = { ...ittf3, pointsPerGame: 21, servesPerTurn: 5 } as const;
    expect(thresholds(rules)).toEqual({ deuceAt: 20, endsSwapAt: 10, expediteMaxTotal: 38 });
  });
});

describe('scoringPresets', () => {
  it('lists both presets', () => {
    expect(scoringPresets.ids()).toEqual(['ittf-11', 'legacy-21']);
  });

  it('builds ittf-11 rules', () => {
    const preset = scoringPresets.get('ittf-11');
    expect(preset.ok && preset.value.rules(3)).toEqual(ittf3);
  });

  it('builds legacy-21 rules', () => {
    const preset = scoringPresets.get('legacy-21');
    expect(preset.ok && preset.value.rules(2)).toEqual({
      gamesToWin: 2,
      pointsPerGame: 21,
      winBy: 2,
      servesPerTurn: 5,
      deuceServesPerTurn: 1,
      swapEndsInDecider: true,
    });
  });
});

describe('validateRules', () => {
  const invalid = (field: string) => err({ code: 'RULES_INVALID', details: { field } });

  const literals: Record<string, readonly MatchRules[]> = {
    'ittf-11': [
      {
        gamesToWin: 1,
        pointsPerGame: 11,
        winBy: 2,
        servesPerTurn: 2,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
      {
        gamesToWin: 2,
        pointsPerGame: 11,
        winBy: 2,
        servesPerTurn: 2,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
      {
        gamesToWin: 3,
        pointsPerGame: 11,
        winBy: 2,
        servesPerTurn: 2,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
      {
        gamesToWin: 4,
        pointsPerGame: 11,
        winBy: 2,
        servesPerTurn: 2,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
    ],
    'legacy-21': [
      {
        gamesToWin: 1,
        pointsPerGame: 21,
        winBy: 2,
        servesPerTurn: 5,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
      {
        gamesToWin: 2,
        pointsPerGame: 21,
        winBy: 2,
        servesPerTurn: 5,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
      {
        gamesToWin: 3,
        pointsPerGame: 21,
        winBy: 2,
        servesPerTurn: 5,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
      {
        gamesToWin: 4,
        pointsPerGame: 21,
        winBy: 2,
        servesPerTurn: 5,
        deuceServesPerTurn: 1,
        swapEndsInDecider: true,
      },
    ],
  };

  it('presets produce the exact hand-written rules and validateRules accepts them', () => {
    for (const [id, list] of Object.entries(literals)) {
      const preset = scoringPresets.get(id);
      expect(preset.ok).toBe(true);
      list.forEach((lit, i) => {
        const g = (i + 1) as 1 | 2 | 3 | 4;
        expect(preset.ok && preset.value.rules(g)).toEqual(lit);
        expect(validateRules(lit)).toEqual(ok(lit));
      });
    }
  });

  it('expediteMaxTotal follows 2 x (points - 2)', () => {
    expect(thresholds(ittf3).expediteMaxTotal).toBe(2 * (11 - 2));
    expect(thresholds({ ...ittf3, pointsPerGame: 21, servesPerTurn: 5 }).expediteMaxTotal).toBe(
      2 * (21 - 2),
    );
  });

  it('returns a fresh object without extra properties', () => {
    const input = { ...ittf3, extra: 1 };
    const result = validateRules(input);
    expect(result).toEqual(ok(ittf3));
    expect(result.ok && result.value).not.toBe(input);
    expect(result.ok && 'extra' in result.value).toBe(false);
  });

  it('rejects 11 points with 5 serves', () => {
    expect(validateRules({ ...ittf3, servesPerTurn: 5 })).toEqual(invalid('servesPerTurn'));
  });

  it('reports the first of two bad fields', () => {
    expect(validateRules({ ...ittf3, gamesToWin: 5, winBy: 1 })).toEqual(invalid('gamesToWin'));
  });

  it('rejects a truly absent key, a string number and a fractional gamesToWin', () => {
    const absent: { -readonly [K in keyof MatchRules]?: MatchRules[K] } = { ...ittf3 };
    delete absent.winBy;
    expect(validateRules(absent)).toEqual(invalid('winBy'));
    expect(validateRules({ ...ittf3, pointsPerGame: '11' })).toEqual(invalid('pointsPerGame'));
    expect(validateRules({ ...ittf3, gamesToWin: 2.5 })).toEqual(invalid('gamesToWin'));
  });

  it('rejects 21 points with 2 serves', () => {
    expect(validateRules({ ...ittf3, pointsPerGame: 21 })).toEqual(invalid('servesPerTurn'));
  });

  it('rejects gamesToWin 5', () => {
    expect(validateRules({ ...ittf3, gamesToWin: 5 })).toEqual(invalid('gamesToWin'));
  });

  it('rejects other bad field values', () => {
    expect(validateRules({ ...ittf3, pointsPerGame: 15 })).toEqual(invalid('pointsPerGame'));
    expect(validateRules({ ...ittf3, winBy: 1 })).toEqual(invalid('winBy'));
    expect(validateRules({ ...ittf3, servesPerTurn: 3 })).toEqual(invalid('servesPerTurn'));
    expect(validateRules({ ...ittf3, deuceServesPerTurn: 2 })).toEqual(
      invalid('deuceServesPerTurn'),
    );
    expect(validateRules({ ...ittf3, swapEndsInDecider: 'yes' })).toEqual(
      invalid('swapEndsInDecider'),
    );
  });

  it('names the first missing field', () => {
    expect(validateRules({})).toEqual(invalid('gamesToWin'));
    expect(validateRules({ ...ittf3, swapEndsInDecider: undefined })).toEqual(
      invalid('swapEndsInDecider'),
    );
  });

  it('rejects non-objects', () => {
    for (const input of [null, undefined, 5, 'x', []]) {
      expect(validateRules(input)).toEqual(invalid('rules'));
    }
  });
});
