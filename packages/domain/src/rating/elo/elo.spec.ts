import { describe, expect, it } from 'vitest';
import type { MatchId, PlayerId } from '../../shared/ids.js';
import type { PlayerRating, RatedMatch } from '../calculator.js';
import { ratingCalculators } from '../registry.js';
import { expectedScore } from './expected.js';
import { kFactor } from './k-factor.js';
import { DEFAULT_ELO_PARAMS, type EloParams } from './params.js';
import { eloCalculator } from './elo.calculator.js';
import { roundHalfAwayFromZero } from './round.js';

const p = (s: string): PlayerId => s as PlayerId;
const m = (s: string): MatchId => s as MatchId;
const match = (a: string, b: string, winner: 'A' | 'B' = 'A'): RatedMatch => ({
  matchId: m('m1'),
  playedAt: 1,
  a: p(a),
  b: p(b),
  winner,
});

describe('expectedScore', () => {
  it('is 0.5 for equal ratings', () => expect(expectedScore(1500, 1500)).toBe(0.5));
});

describe('roundHalfAwayFromZero', () => {
  it('rounds halves away from zero', () => {
    expect(roundHalfAwayFromZero(12.5)).toBe(13);
    expect(roundHalfAwayFromZero(-12.5)).toBe(-13);
    expect(roundHalfAwayFromZero(15.19)).toBe(15);
  });
  it('returns +0 for inputs rounding to zero', () => {
    expect(Object.is(roundHalfAwayFromZero(-0.4), 0)).toBe(true);
    expect(Object.is(roundHalfAwayFromZero(-0), 0)).toBe(true);
  });
});

describe('kFactor', () => {
  it('is provisional below the threshold', () => {
    expect(kFactor(DEFAULT_ELO_PARAMS, 9)).toBe(40);
    expect(kFactor(DEFAULT_ELO_PARAMS, 10)).toBe(20);
  });
});

describe('validateParams', () => {
  const v = (x: unknown) => eloCalculator.validateParams(x);
  it('accepts defaults and returns a fresh object', () => {
    const r = v({ ...DEFAULT_ELO_PARAMS, extra: 1 });
    expect(r).toEqual({ ok: true, value: DEFAULT_ELO_PARAMS });
  });
  it.each([
    [{ ...DEFAULT_ELO_PARAMS, k: 0 }, 'k'],
    [{ ...DEFAULT_ELO_PARAMS, k: 20.5 }, 'k'],
    [{ ...DEFAULT_ELO_PARAMS, k: 101 }, 'k'],
    [{ initialRating: 1500, provisionalK: 40, provisionalMatches: 10 }, 'k'],
    [{ ...DEFAULT_ELO_PARAMS, initialRating: 99 }, 'initialRating'],
    [{ ...DEFAULT_ELO_PARAMS, provisionalK: 0 }, 'provisionalK'],
    [{ ...DEFAULT_ELO_PARAMS, provisionalMatches: -1 }, 'provisionalMatches'],
    [{ ...DEFAULT_ELO_PARAMS, provisionalMatches: 101 }, 'provisionalMatches'],
    [{ ...DEFAULT_ELO_PARAMS, initialRating: 3001, k: 0 }, 'initialRating'],
    [null, 'params'],
    [[], 'params'],
    ['x', 'params'],
  ])('rejects %j at %s', (input, field) => {
    expect(v(input)).toEqual({
      ok: false,
      error: { code: 'RATING_PARAMS_INVALID', details: { field } },
    });
  });
});

describe('recompute (single match)', () => {
  const run = (params: EloParams, start: [string, PlayerRating][], ms: RatedMatch[]) =>
    eloCalculator.recompute({
      params,
      start: new Map(start.map(([k, x]) => [p(k), x])),
      matches: ms,
    });

  it('moves two new players by the provisional K', () => {
    const r = run(DEFAULT_ELO_PARAMS, [], [match('a', 'b')]);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries).toEqual([
      { matchId: m('m1'), playerId: p('a'), before: 1500, after: 1520, delta: 20, k: 40 },
      { matchId: m('m1'), playerId: p('b'), before: 1500, after: 1480, delta: -20, k: 40 },
    ]);
    expect(r.value.standings.get(p('a'))).toEqual({ rating: 1520, ratedMatches: 1 });
    expect(r.value.standings.get(p('b'))).toEqual({ rating: 1480, ratedMatches: 1 });
  });

  it('uses the established K for a 1400 vs 1600 upset', () => {
    const r = run(
      DEFAULT_ELO_PARAMS,
      [
        ['a', { rating: 1400, ratedMatches: 10 }],
        ['b', { rating: 1600, ratedMatches: 10 }],
      ],
      [match('a', 'b')],
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries.map((e) => e.delta)).toEqual([15, -15]);
  });

  it('rounds 12.5 away from zero for both sides', () => {
    const r = run({ ...DEFAULT_ELO_PARAMS, k: 25, provisionalMatches: 0 }, [], [match('a', 'b')]);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries.map((e) => e.delta)).toEqual([13, -13]);
  });

  it('rejects a match against oneself', () => {
    const r = run(DEFAULT_ELO_PARAMS, [], [match('a', 'a')]);
    expect(r).toEqual({ ok: false, error: { code: 'SAME_PLAYER', details: { matchId: 'm1' } } });
  });

  it('is registered as elo', () => {
    expect(ratingCalculators.get('elo')).toEqual({ ok: true, value: eloCalculator });
  });
});
