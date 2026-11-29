import { describe, expect, it } from 'vitest';
import type { Side } from '../shared/side.js';
import { deriveLeftEnd } from './ends.js';
import type { ScoreEvent } from './events.js';
import { foldMatch } from './fold.js';
import { scoringPresets, type MatchRules } from './rules.js';
import { deriveServer } from './serve.js';

function rules(id: string): MatchRules {
  const preset = scoringPresets.get(id);
  if (!preset.ok) throw new Error(id);
  return preset.value.rules(2);
}
const r11 = rules('ittf-11');
const r21 = rules('legacy-21');

const serverAt = (r: MatchRules, p: number, gameIndex = 0): Side =>
  deriveServer({
    firstServer: 'A',
    gameIndex,
    score: [p, 0],
    rules: r,
    sequenceFlipped: false,
    expediteAnchor: null,
  });

describe('deriveServer', () => {
  it.each([
    [0, 'A'],
    [1, 'A'],
    [2, 'B'],
    [3, 'B'],
    [4, 'A'],
    [20, 'A'],
    [21, 'B'],
    [22, 'A'],
    [46, 'A'],
    [47, 'B'],
  ] as const)('11-point, game 0, total points %i -> %s', (p, side) => {
    expect(serverAt(r11, p)).toBe(side);
  });

  it('the second game starts with the other player', () => {
    expect(serverAt(r11, 0, 1)).toBe('B');
    expect(serverAt(r11, 0, 2)).toBe('A');
  });

  it.each([
    [0, 'A'],
    [4, 'A'],
    [5, 'B'],
    [9, 'B'],
    [40, 'A'],
    [41, 'B'],
  ] as const)('21-point, game 0, total points %i -> %s', (p, side) => {
    expect(serverAt(r21, p)).toBe(side);
  });

  it('inverts the sequence when flipped', () => {
    const input = {
      firstServer: 'A',
      gameIndex: 0,
      score: [0, 0],
      rules: r11,
      sequenceFlipped: true,
      expediteAnchor: null,
    } as const;
    expect(deriveServer(input)).toBe('B');
  });

  it('alternates every point from the expedite anchor', () => {
    const input = {
      firstServer: 'A',
      gameIndex: 0,
      score: [9, 9],
      rules: r11,
      sequenceFlipped: false,
      expediteAnchor: { fromPoint: 16, server: 'B' },
    } as const;
    expect(deriveServer({ ...input, score: [9, 8] })).toBe('A');
    expect(deriveServer(input)).toBe('B');
  });
});

describe('deriveLeftEnd', () => {
  const base = { initialLeft: 'A', gameIndex: 0, decidingSwapDone: false, manualFlips: 0 } as const;
  it('swaps every game, in the decider and per manual flip', () => {
    expect(deriveLeftEnd(base)).toBe('A');
    expect(deriveLeftEnd({ ...base, gameIndex: 1 })).toBe('B');
    expect(deriveLeftEnd({ ...base, gameIndex: 2, decidingSwapDone: true })).toBe('B');
    expect(deriveLeftEnd({ ...base, manualFlips: 1 })).toBe('B');
    expect(deriveLeftEnd({ ...base, manualFlips: 2 })).toBe('A');
  });
});

const start: ScoreEvent = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } };
const points = (s: string): ScoreEvent[] =>
  [...s].map((c) => ({ type: 'point.won', side: c === 'A' ? 'A' : 'B' }));
const leftEnd = (r: MatchRules, events: ScoreEvent[]) => {
  const res = foldMatch(r, events);
  if (!res.ok) throw new Error(res.error.code);
  return res.value.leftEnd;
};

describe('deciding-game ends', () => {
  it('does not swap when swapEndsInDecider is false', () => {
    const r = { ...rules('ittf-11'), gamesToWin: 1, swapEndsInDecider: false } as const;
    expect(leftEnd(r, [start, ...points('AAAAAA')])).toBe('A');
  });

  it('swaps when the trailing side is the one that reaches the threshold first', () => {
    const r = { ...r11, gamesToWin: 1 } as const;
    expect(leftEnd(r, [start, ...points('AAAABBBBB')])).toBe('B');
  });

  it('swaps only once in the deciding game', () => {
    const r = { ...r11, gamesToWin: 1 } as const;
    expect(leftEnd(r, [start, ...points('AAAAABBBBBB')])).toBe('B');
  });
});
