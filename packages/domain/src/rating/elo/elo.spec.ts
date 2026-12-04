import { describe, expect, expectTypeOf, it } from 'vitest';
import type { MatchId, PlayerId } from '../../shared/ids.js';
import type {
  PlayerRating,
  RatedMatch,
  RatingError,
  RatingErrorDetails,
  StartingRating,
} from '../calculator.js';
import { ratingCalculators } from '../registry.js';
import { kFactor } from './k-factor.js';
import { DEFAULT_ELO_PARAMS, type EloParams } from './params.js';
import { eloCalculator } from './elo.calculator.js';
import { roundHalfAwayFromZero } from './round.js';

const p = (s: string): PlayerId => s as PlayerId;
const m = (s: string): MatchId => s as MatchId;
const match = (a: string, b: string, winner: 'A' | 'B' = 'A', id = 'm1'): RatedMatch => ({
  matchId: m(id),
  playedAt: 1,
  a: p(a),
  b: p(b),
  winner,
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
  it('accepts defaults', () => {
    expect(v(DEFAULT_ELO_PARAMS)).toEqual({ ok: true, value: DEFAULT_ELO_PARAMS });
  });
  it('returns a fresh object without extra properties', () => {
    const input = { initialRating: 1200, provisionalK: 30, provisionalMatches: 5, k: 10, extra: 1 };
    const r = v(input);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).not.toBe(input);
    expect(r.value).toEqual({
      initialRating: 1200,
      provisionalK: 30,
      provisionalMatches: 5,
      k: 10,
    });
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
    [{ ...DEFAULT_ELO_PARAMS, initialRating: 99, provisionalK: 0 }, 'initialRating'],
    [{ ...DEFAULT_ELO_PARAMS, provisionalK: 0, provisionalMatches: -1 }, 'provisionalK'],
    [{ ...DEFAULT_ELO_PARAMS, provisionalMatches: -1, k: 0 }, 'provisionalMatches'],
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

const standing = (list: readonly StartingRating[], id: string): PlayerRating | undefined => {
  const found = list.find((x) => x.playerId === id);
  return found && { rating: found.rating, ratedMatches: found.ratedMatches };
};

describe('recompute (single match)', () => {
  const run = (params: EloParams, start: [string, PlayerRating][], ms: RatedMatch[]) =>
    eloCalculator.recompute({
      params,
      start: start.map(([k, x]) => ({ playerId: p(k), ...x })),
      matches: ms,
    });

  it('moves two new players by the provisional K', () => {
    const r = run(DEFAULT_ELO_PARAMS, [], [match('a', 'b')]);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries).toEqual([
      { matchId: m('m1'), playerId: p('a'), before: 1500, after: 1520, delta: 20, k: 40 },
      { matchId: m('m1'), playerId: p('b'), before: 1500, after: 1480, delta: -20, k: 40 },
    ]);
    expect(standing(r.value.standings, 'a')).toEqual({ rating: 1520, ratedMatches: 1 });
    expect(standing(r.value.standings, 'b')).toEqual({ rating: 1480, ratedMatches: 1 });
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

  it('returns SAME_PLAYER for a bad match mid-list (all-or-nothing)', () => {
    const r = run(
      DEFAULT_ELO_PARAMS,
      [],
      [match('a', 'b', 'A', 'm1'), match('c', 'c', 'A', 'm2'), match('a', 'c', 'A', 'm3')],
    );
    expect(r).toEqual({ ok: false, error: { code: 'SAME_PLAYER', details: { matchId: 'm2' } } });
  });

  it('is not zero-sum when the players have different K', () => {
    const r = run(
      DEFAULT_ELO_PARAMS,
      [
        ['a', { rating: 1500, ratedMatches: 0 }],
        ['b', { rating: 1500, ratedMatches: 10 }],
      ],
      [match('a', 'b')],
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries.map((e) => [e.delta, e.k])).toEqual([
      [20, 40],
      [-10, 20],
    ]);
  });

  it('feeds standings of each match into the next', () => {
    const r = run(DEFAULT_ELO_PARAMS, [], [match('a', 'b'), match('a', 'b')]);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries.slice(2).map((e) => [e.before, e.delta, e.after, e.k])).toEqual([
      [1520, 18, 1538, 40],
      [1480, -18, 1462, 40],
    ]);
    expect(standing(r.value.standings, 'a')).toEqual({ rating: 1538, ratedMatches: 2 });
  });

  it('switches to the established K once ratedMatches reaches 9 -> 10 inside recompute', () => {
    const r = run(
      DEFAULT_ELO_PARAMS,
      [
        ['a', { rating: 1500, ratedMatches: 9 }],
        ['b', { rating: 1500, ratedMatches: 10 }],
      ],
      [match('a', 'b'), match('a', 'b')],
    );
    if (!r.ok) throw new Error('expected ok');
    const [a1, b1, a2, b2] = r.value.entries;
    expect([a1?.k, b1?.k]).toEqual([40, 20]);
    expect([a2?.k, b2?.k]).toEqual([20, 20]);
    expect([a2?.before, a2?.delta, b2?.before, b2?.delta]).toEqual([1520, 9, 1490, -9]);
  });

  it('applies initialRating to missing players only and does not mutate start', () => {
    const bRating: PlayerRating = { rating: 1300, ratedMatches: 5 };
    const start: StartingRating[] = [{ playerId: p('b'), ...bRating }];
    const r = eloCalculator.recompute({
      params: { ...DEFAULT_ELO_PARAMS, initialRating: 1200 },
      start,
      matches: [match('a', 'b')],
    });
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.entries.map((e) => [e.before, e.delta, e.k])).toEqual([
      [1200, 26, 40],
      [1300, -26, 40],
    ]);
    expect(standing(r.value.standings, 'a')).toEqual({ rating: 1226, ratedMatches: 1 });
    expect(standing(r.value.standings, 'b')).toEqual({ rating: 1274, ratedMatches: 6 });
    expect(start).toEqual([{ playerId: p('b'), rating: 1300, ratedMatches: 5 }]);
    expect(bRating).toEqual({ rating: 1300, ratedMatches: 5 });
    expect(r.value.standings).not.toBe(start);
  });

  it('returns standings sorted by playerId in code-unit order', () => {
    const r = run(DEFAULT_ELO_PARAMS, [], [match('b', 'a'), match('c', 'B', 'A', 'm2')]);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.standings.map((x) => x.playerId)).toEqual(['B', 'a', 'b', 'c']);
  });

  it('is registered as elo and accepts validated params', () => {
    const calc = ratingCalculators.get('elo');
    if (!calc.ok) throw new Error('expected ok');
    const input = { params: DEFAULT_ELO_PARAMS, start: [], matches: [match('a', 'b')] };
    expect(calc.value.id).toBe('elo');
    expect(calc.value.recompute(input)).toEqual(eloCalculator.recompute(input));
    expect(calc.value.validateParams(DEFAULT_ELO_PARAMS)).toEqual({
      ok: true,
      value: DEFAULT_ELO_PARAMS,
    });
  });

  it('re-validates unknown params before recompute', () => {
    const calc = ratingCalculators.get('elo');
    if (!calc.ok) throw new Error('expected ok');
    expect(calc.value.recompute({ params: { k: 0 }, start: [], matches: [] })).toEqual({
      ok: false,
      error: { code: 'RATING_PARAMS_INVALID', details: { field: 'initialRating' } },
    });
  });
});

describe('recompute: the starting ratings', () => {
  const at = (rating: number, ratedMatches = 0) => ({ rating, ratedMatches });

  it('rejects a player listed twice instead of keeping the last one', () => {
    const start = [
      { playerId: p('a'), ...at(1500) },
      { playerId: p('a'), ...at(1700) },
    ];
    const r = eloCalculator.recompute({ params: DEFAULT_ELO_PARAMS, start, matches: [] });
    expect(r).toEqual({
      ok: false,
      error: { code: 'START_INVALID', details: { playerId: 'a', field: 'playerId' } },
    });
  });

  it.each([
    ['a fractional rating', at(1500.5), 'rating'],
    ['a NaN rating', at(Number.NaN), 'rating'],
    ['a fractional match count', at(1500, 1.5), 'ratedMatches'],
    ['a negative match count', at(1500, -1), 'ratedMatches'],
  ])('rejects %s', (_name, rating, field) => {
    const start = [{ playerId: p('a'), ...rating }];
    const r = eloCalculator.recompute({
      params: DEFAULT_ELO_PARAMS,
      start,
      matches: [match('a', 'b')],
    });
    expect(r).toEqual({
      ok: false,
      error: { code: 'START_INVALID', details: { playerId: 'a', field } },
    });
  });
});

describe('RatingError details (types)', () => {
  it('types rating details per code', () => {
    expectTypeOf<Extract<RatingError, { code: 'SAME_PLAYER' }>['details']>().toEqualTypeOf<
      RatingErrorDetails['SAME_PLAYER']
    >();
    expectTypeOf<RatingErrorDetails['RATING_PARAMS_INVALID']>().toEqualTypeOf<{
      readonly field: string;
    }>();
  });
});
