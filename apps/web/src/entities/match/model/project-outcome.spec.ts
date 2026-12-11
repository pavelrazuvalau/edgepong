import { scoringPresets, type MatchOutcome, type MatchRules } from '@edgepong/domain/scoring';
import { describe, expect, it } from 'vitest';
import { projectOutcome } from './project-outcome';

const rulesOf = (preset: 'ittf-11' | 'legacy-21', gamesToWin: 1 | 2 | 3 | 4): MatchRules => {
  const found = scoringPresets.get(preset);
  if (!found.ok) throw new Error(`no preset ${preset}`);
  return found.value.rules(gamesToWin);
};
const BO3 = rulesOf('ittf-11', 2);

describe('projectOutcome', () => {
  it('folds an entered best-of-three to the same games and winner', () => {
    const outcome: MatchOutcome = {
      kind: 'played',
      winner: 'A',
      games: [
        [11, 7],
        [9, 11],
        [11, 5],
      ],
    };
    const state = projectOutcome(BO3, outcome);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe('A');
    expect(state.games).toEqual(outcome.games);
    expect(state.gamesWon).toEqual({ A: 2, B: 1 });
    expect(state.outcome).toEqual(outcome);
  });

  it('keeps deuce runs and 21-point games ("23 : 21", "22 : 20")', () => {
    const legacy = rulesOf('legacy-21', 2);
    const outcome: MatchOutcome = {
      kind: 'played',
      winner: 'B',
      games: [
        [23, 21],
        [20, 22],
        [5, 21],
      ],
    };
    const state = projectOutcome(legacy, outcome);
    expect(state.winner).toBe('B');
    expect(state.games).toEqual(outcome.games);
  });

  it('projects a one-game match', () => {
    const state = projectOutcome(rulesOf('ittf-11', 1), {
      kind: 'played',
      winner: 'B',
      games: [[13, 15]],
    });
    expect(state.winner).toBe('B');
    expect(state.games).toEqual([[13, 15]]);
  });

  it('projects a retirement with the game in play kept', () => {
    const state = projectOutcome(BO3, {
      kind: 'retired',
      winner: 'A',
      games: [
        [11, 6],
        [0, 4],
      ],
    });
    expect(state.status).toBe('abandoned');
    expect(state.winner).toBe('A');
    expect(state.outcome?.kind).toBe('retired');
  });

  it('projects a walkover', () => {
    const state = projectOutcome(BO3, { kind: 'walkover', winner: 'B' });
    expect(state.status).toBe('abandoned');
    expect(state.winner).toBe('B');
  });

  it('throws on an outcome the rules reject (it must be validated first)', () => {
    expect(() => projectOutcome(BO3, { kind: 'played', winner: 'A', games: [[11, 10]] })).toThrow(
      /projectOutcome/,
    );
  });
});
