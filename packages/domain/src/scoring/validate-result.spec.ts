import { describe, expect, it } from 'vitest';
import type { GameScore, MatchOutcome } from './outcome.js';
import { isRatable } from './outcome.js';
import { foldMatch } from './fold.js';
import { scoringPresets, type GamesToWin, type MatchRules } from './rules.js';
import {
  isCompleteGame,
  validateOutcome,
  validateResult,
  validateRetiredResult,
} from './validate-result.js';

function rulesOf(preset: string, gamesToWin: GamesToWin): MatchRules {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`Unknown preset: ${preset}`);
  return found.value.rules(gamesToWin);
}

const bo5 = rulesOf('ittf-11', 3);
const bo3 = rulesOf('ittf-11', 2);

const problem = (r: ReturnType<typeof validateResult>) =>
  r.ok ? null : { code: r.error.code, ...r.error.details };

describe('validateResult', () => {
  it('accepts a Bo5 won 3:1', () => {
    const games: GameScore[] = [
      [11, 7],
      [9, 11],
      [11, 5],
      [11, 8],
    ];
    expect(validateResult(bo5, games)).toEqual({
      ok: true,
      value: { kind: 'played', winner: 'A', games },
    });
  });

  it('accepts long deuce games and picks the winner on the last game', () => {
    const games: GameScore[] = [
      [25, 23],
      [10, 12],
      [13, 15],
    ];
    const r = validateResult(bo3, games);
    expect(r.ok && r.value).toEqual({ kind: 'played', winner: 'B', games });
  });

  it.each<[string, GameScore[], string]>([
    ['margin beyond deuce', [[25, 22]], 'margin'],
    ['over the limit without deuce', [[12, 9]], 'margin'],
    ['one-point deuce lead', [[11, 10]], 'margin'],
    ['a tied game', [[11, 11]], 'margin'],
    ['below the point limit', [[10, 8]], 'incomplete'],
    ['a 0:0 game', [[0, 0]], 'incomplete'],
    ['a negative score', [[11, -1]], 'score'],
    ['a fractional score', [[11, 2.5]], 'score'],
  ])('rejects %s', (_n, games, expected) => {
    expect(problem(validateResult(bo3, games))).toEqual({
      code: 'RESULT_INVALID',
      game: 0,
      problem: expected,
    });
  });

  it('names the offending game index', () => {
    expect(
      problem(
        validateResult(bo5, [
          [11, 7],
          [11, 9],
          [11, 12],
        ]),
      ),
    ).toEqual({ code: 'RESULT_INVALID', game: 2, problem: 'margin' });
  });

  it('rejects a game after the match was decided', () => {
    const r = validateResult(bo5, [
      [11, 1],
      [11, 2],
      [11, 3],
      [11, 4],
    ]);
    expect(problem(r)).toEqual({ code: 'RESULT_INVALID', game: 3, problem: 'after-decided' });
  });

  it('rejects an undecided match', () => {
    const r = validateResult(bo5, [
      [11, 1],
      [11, 2],
      [3, 11],
    ]);
    expect(problem(r)).toEqual({ code: 'RESULT_INVALID', game: 3, problem: 'not-decided' });
    expect(problem(validateResult(bo5, []))).toEqual({
      code: 'RESULT_INVALID',
      game: 0,
      problem: 'not-decided',
    });
  });

  it('accepts 21-point games in legacy-21', () => {
    const legacy = rulesOf('legacy-21', 2);
    const games: GameScore[] = [
      [21, 19],
      [21, 5],
    ];
    expect(validateResult(legacy, games).ok).toBe(true);
    expect(problem(validateResult(legacy, [[21, 20]]))).toMatchObject({ problem: 'margin' });
  });
});

describe('validateRetiredResult', () => {
  it('accepts a partial last game', () => {
    const games: GameScore[] = [
      [11, 4],
      [5, 3],
    ];
    expect(validateRetiredResult(bo3, games, 'A', 'retired')).toEqual({
      ok: true,
      value: { kind: 'retired', winner: 'A', games },
    });
  });

  it('accepts a last game in deuce and no games at all', () => {
    expect(validateRetiredResult(bo3, [[12, 11]], 'B', 'disqualified').ok).toBe(true);
    expect(validateRetiredResult(bo3, [], 'B', 'disqualified').ok).toBe(true);
  });

  it('accepts a completed last game while the match is open', () => {
    expect(validateRetiredResult(bo3, [[11, 4]], 'B', 'retired').ok).toBe(true);
  });

  it('rejects a negative or fractional partial game', () => {
    expect(problem(validateRetiredResult(bo3, [[-3, 2]], 'A', 'retired'))).toEqual({
      code: 'RESULT_INVALID',
      game: 0,
      problem: 'score',
    });
    expect(
      problem(
        validateRetiredResult(
          bo3,
          [
            [11, 4],
            [1.5, 0],
          ],
          'A',
          'retired',
        ),
      ),
    ).toMatchObject({
      game: 1,
      problem: 'score',
    });
  });

  it('rejects a match decided by a finished deuce last game (12:10 is not partial)', () => {
    const r = validateRetiredResult(
      bo3,
      [
        [11, 5],
        [12, 10],
      ],
      'B',
      'retired',
    );
    expect(problem(r)).toEqual({ code: 'RESULT_INVALID', game: 1, problem: 'after-decided' });
  });

  it('counts a finished deuce game as won and keeps an 11:10 game partial', () => {
    expect(validateRetiredResult(bo3, [[12, 10]], 'B', 'retired').ok).toBe(true);
    expect(validateRetiredResult(bo3, [[11, 10]], 'B', 'retired').ok).toBe(true);
    // A deuce deciding game (12:10) as the last game is finished, so the match was decided.
    expect(
      problem(
        validateRetiredResult(
          bo3,
          [
            [12, 10],
            [10, 12],
            [12, 10],
          ],
          'B',
          'retired',
        ),
      ),
    ).toEqual({ code: 'RESULT_INVALID', game: 2, problem: 'after-decided' });
  });

  it('rejects a complete match', () => {
    const r = validateRetiredResult(
      bo3,
      [
        [11, 4],
        [11, 5],
      ],
      'A',
      'retired',
    );
    expect(problem(r)).toEqual({ code: 'RESULT_INVALID', game: 1, problem: 'after-decided' });
  });

  it('rejects a game after the match was decided', () => {
    const r = validateRetiredResult(
      bo3,
      [
        [11, 4],
        [11, 5],
        [3, 1],
      ],
      'A',
      'retired',
    );
    expect(problem(r)).toEqual({ code: 'RESULT_INVALID', game: 2, problem: 'after-decided' });
  });

  it('rejects an impossible last game and an invalid earlier game', () => {
    expect(problem(validateRetiredResult(bo3, [[12, 9]], 'A', 'retired'))).toEqual({
      code: 'RESULT_INVALID',
      game: 0,
      problem: 'margin',
    });
    expect(
      problem(
        validateRetiredResult(
          bo3,
          [
            [10, 8],
            [3, 1],
          ],
          'A',
          'retired',
        ),
      ),
    ).toEqual({ code: 'RESULT_INVALID', game: 0, problem: 'incomplete' });
  });
});

describe('validateOutcome', () => {
  const played: MatchOutcome = {
    kind: 'played',
    winner: 'A',
    games: [
      [11, 7],
      [11, 9],
    ],
  };

  it('dispatches on the outcome kind', () => {
    expect(validateOutcome(bo3, played)).toEqual({ ok: true, value: played });
    const retired: MatchOutcome = { kind: 'retired', winner: 'B', games: [[3, 5]] };
    expect(validateOutcome(bo3, retired)).toEqual({ ok: true, value: retired });
    const walkover: MatchOutcome = { kind: 'walkover', winner: 'B' };
    expect(validateOutcome(bo3, walkover)).toEqual({ ok: true, value: walkover });
  });

  it('rejects a played outcome whose winner contradicts the games', () => {
    expect(problem(validateOutcome(bo3, { ...played, winner: 'B' }))).toEqual({
      code: 'RESULT_INVALID',
      game: 1,
      problem: 'winner-mismatch',
    });
  });

  it('rejects invalid games of a played and of a retired outcome', () => {
    expect(problem(validateOutcome(bo3, { ...played, games: [[11, 10]] }))).toMatchObject({
      problem: 'margin',
    });
    expect(
      problem(
        validateOutcome(bo3, {
          kind: 'disqualified',
          winner: 'A',
          games: [
            [9, 9],
            [1, 0],
          ],
        }),
      ),
    ).toMatchObject({ problem: 'incomplete' });
  });
});

describe('through the fold', () => {
  const started = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } } as const;

  it('result.corrected reports the problem and the game', () => {
    const outcome: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 10]] };
    const folded = foldMatch(bo3, [started, { type: 'result.corrected', outcome, reason: 'x' }]);
    expect(!folded.ok && folded.error).toMatchObject({
      code: 'RESULT_INVALID',
      atIndex: 1,
      details: { game: 0, problem: 'margin' },
    });
  });

  it('a retirement is not ratable', () => {
    const folded = foldMatch(bo3, [
      started,
      { type: 'match.abandoned', reason: 'retired', winner: 'A' },
    ]);
    const outcome = folded.ok ? folded.value.outcome : null;
    expect(outcome).toEqual({ kind: 'retired', winner: 'A', games: [] });
    expect(outcome !== null && isRatable(outcome)).toBe(false);
  });
});

describe('isCompleteGame', () => {
  it.each([
    [[11, 9], 11, true],
    [[3, 11], 11, true],
    [[12, 10], 11, true],
    [[16, 14], 11, true],
    [[11, 10], 11, false],
    [[10, 8], 11, false],
    [[13, 9], 11, false],
    [[21, 15], 21, true],
    [[22, 20], 21, true],
    [[11, 5], 21, false],
    [[21, 20], 21, false],
  ] as const)('%j at %i points: %s', (game, points, complete) => {
    expect(isCompleteGame(game, points)).toBe(complete);
  });
});
