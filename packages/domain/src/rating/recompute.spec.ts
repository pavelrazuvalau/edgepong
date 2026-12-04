import { describe, expect, it } from 'vitest';
import type { MatchId, PlayerId } from '../shared/ids.js';
import { seededRandom } from '../shared/random.js';
import type { RatedMatch, StartingRating } from './calculator.js';
import { eloCalculator } from './elo/elo.calculator.js';
import { DEFAULT_ELO_PARAMS } from './elo/params.js';

const p = (s: string): PlayerId => s as PlayerId;
const mid = (s: string): MatchId => s as MatchId;
const mk = (id: string, playedAt: number, a: string, b: string): RatedMatch => ({
  matchId: mid(id),
  playedAt,
  a: p(a),
  b: p(b),
  winner: 'A',
});

function recompute(matches: readonly RatedMatch[], start: readonly StartingRating[] = []) {
  const r = eloCalculator.recompute({ params: DEFAULT_ELO_PARAMS, start, matches });
  if (!r.ok) throw new Error('expected ok');
  return r.value;
}

function generateLeague(seed: string, players: number, count: number): RatedMatch[] {
  const random = seededRandom(seed);
  const out: RatedMatch[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = random.nextInt(players);
    const b = (a + 1 + random.nextInt(players - 1)) % players;
    out.push({
      matchId: mid(`m${String(i).padStart(4, '0')}`),
      playedAt: 1_000 * (i + 1),
      a: p(`p${a}`),
      b: p(`p${b}`),
      winner: random.nextInt(2) === 0 ? 'A' : 'B',
    });
  }
  return out;
}

describe('eloCalculator.recompute ordering', () => {
  it('gives the same output for unsorted and sorted input', () => {
    const sorted = [mk('m1', 1, 'a', 'b'), mk('m2', 2, 'b', 'c'), mk('m3', 3, 'a', 'c')];
    const unsorted = [sorted[2], sorted[0], sorted[1]] as RatedMatch[];
    expect(recompute(unsorted)).toEqual(recompute(sorted));
  });

  it('orders equal playedAt by matchId (plain string comparison)', () => {
    // 'B' < 'a' in code-unit order; localeCompare would put 'a' first.
    const first = mk('B', 5, 'a', 'b');
    const second = mk('a', 5, 'b', 'c');
    const out = recompute([second, first]);
    expect(out.entries.map((e) => e.matchId)).toEqual(['B', 'B', 'a', 'a']);
  });

  it('does not mutate the input array', () => {
    const input = [mk('m2', 2, 'a', 'b'), mk('m1', 1, 'a', 'b')];
    const copy = [...input];
    recompute(input);
    expect(input).toEqual(copy);
  });

  it('starts missing players at initialRating with 0 rated matches, A entry before B', () => {
    const out = recompute([mk('m1', 1, 'a', 'b')]);
    expect(out.entries.map((e) => [e.playerId, e.before, e.k])).toEqual([
      ['a', 1500, 40],
      ['b', 1500, 40],
    ]);
    expect(out.standings.find((x) => x.playerId === 'a')).toEqual({
      playerId: 'a',
      rating: 1520,
      ratedMatches: 1,
    });
  });
});

describe('eloCalculator.recompute checkpoint property', () => {
  const matches = generateLeague('rating-prop', 6, 200);
  const full = recompute(matches);

  it.each([0, 1, 57, 199])(
    'recomputing the tail from the standings after match %i equals the full run',
    (n) => {
      const head = recompute(matches.slice(0, n));
      const tail = recompute(matches.slice(n), head.standings);
      expect(tail.entries).toEqual(full.entries.slice(2 * n));
      expect(tail.standings).toEqual(full.standings);
    },
  );
});
