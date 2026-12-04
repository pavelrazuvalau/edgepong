import { describe, expect, it } from 'vitest';
import type { GameScore, MatchOutcome } from '../../../scoring/index.js';
import { seededRandom, shuffle } from '../../../shared/random.js';
import type { EntryId } from '../../ids.js';
import { rankGroup } from './standings.js';
import { tallyOutcome, type MatchTally } from './tally.js';

type Row = { a: EntryId; b: EntryId; t: MatchTally };
const id = (s: string): EntryId => s as EntryId;
const ids = (...s: string[]): EntryId[] => s.map(id);

/** A played match, games from a's point of view; the winner is whoever took more games. */
function played(a: string, b: string, games: GameScore[], gamesToWin: 2 | 3 = 2): Row {
  const winsA = games.filter(([x, y]) => x > y).length;
  const outcome: MatchOutcome = { kind: 'played', winner: winsA === gamesToWin ? 'A' : 'B', games };
  return { a: id(a), b: id(b), t: tallyOutcome(outcome, { gamesToWin, pointsPerGame: 11 }) };
}
const walkover = (winner: string, loser: string, gamesToWin: 2 | 3 = 2): Row => ({
  a: id(winner),
  b: id(loser),
  t: tallyOutcome({ kind: 'walkover', winner: 'A' }, { gamesToWin, pointsPerGame: 11 }),
});
const win2 = (a: string, b: string): Row =>
  played(a, b, [
    [11, 5],
    [11, 5],
  ]);
const order = (s: readonly { entryId: EntryId }[]): string[] => s.map((x) => x.entryId);
const decided = (s: readonly { entryId: EntryId; decidedBy: unknown }[]) =>
  Object.fromEntries(s.map((x) => [x.entryId, x.decidedBy]));

describe('rankGroup', () => {
  it('a single entry is rank 1 with decidedBy null', () => {
    const s = rankGroup(ids('a'), [], 7);
    expect(s).toEqual([
      {
        entryId: 'a',
        rank: 1,
        played: 0,
        won: 0,
        lost: 0,
        matchPoints: 0,
        gamesWon: 0,
        gamesLost: 0,
        pointsWon: 0,
        pointsLost: 0,
        decidedBy: null,
      },
    ]);
  });

  it('orders by overall match points; unique totals are decided by matchPoints', () => {
    const s = rankGroup(ids('a', 'b', 'c'), [win2('c', 'a'), win2('c', 'b'), win2('b', 'a')], 7);
    expect(order(s)).toEqual(['c', 'b', 'a']);
    expect(s.map((x) => [x.rank, x.matchPoints, x.decidedBy])).toEqual([
      [1, 4, 'matchPoints'],
      [2, 3, 'matchPoints'],
      [3, 2, 'matchPoints'],
    ]);
    expect(s[0]).toMatchObject({
      played: 2,
      won: 2,
      lost: 0,
      gamesWon: 4,
      gamesLost: 0,
      pointsWon: 44,
      pointsLost: 20,
    });
  });

  it('a 3-way tie on match points is resolved by the game ratio among the three', () => {
    const rows = [
      played(
        'a',
        'b',
        [
          [11, 1],
          [11, 2],
          [11, 3],
        ],
        3,
      ),
      played(
        'b',
        'c',
        [
          [11, 1],
          [11, 2],
          [9, 11],
          [11, 3],
        ],
        3,
      ),
      played(
        'c',
        'a',
        [
          [11, 1],
          [9, 11],
          [11, 2],
          [8, 11],
          [11, 3],
        ],
        3,
      ),
    ];
    const s = rankGroup(ids('a', 'b', 'c'), rows, 7);
    // games a 5/3, c 4/5, b 3/4
    expect(order(s)).toEqual(['a', 'c', 'b']);
    expect(decided(s)).toEqual({ a: 'gameRatio', b: 'gameRatio', c: 'gameRatio' });
  });

  it('re-ranks the still-tied pair from match points between only the two of them (Reg 3.7.5.3)', () => {
    // a, b, c level on 4 overall; among them a has 4, b and c 2 each (b lost to a in play,
    // c by walkover). Game ratio among all three would put b (4/6) above c (3/5), but after a is
    // separated, b and c are re-ranked by their own match, which c won.
    const rows = [
      played(
        'a',
        'b',
        [
          [11, 1],
          [9, 11],
          [11, 2],
          [9, 11],
          [11, 3],
        ],
        3,
      ),
      walkover('a', 'c', 3),
      played(
        'c',
        'b',
        [
          [11, 1],
          [9, 11],
          [11, 2],
          [9, 11],
          [11, 3],
        ],
        3,
      ),
      walkover('d', 'a', 3),
      walkover('b', 'd', 3),
      walkover('c', 'd', 3),
    ];
    const s = rankGroup(ids('a', 'b', 'c', 'd'), rows, 7);
    expect(s.map((x) => x.matchPoints)).toEqual([4, 4, 4, 2]);
    expect(order(s)).toEqual(['a', 'c', 'b', 'd']);
    expect(decided(s)).toEqual({
      a: 'headToHead',
      c: 'headToHead',
      b: 'headToHead',
      d: 'matchPoints',
    });
  });

  it('a 4-way tie splits on game ratio and the remaining pair restarts on its own match', () => {
    const rows = [
      played('a', 'c', [
        [11, 5],
        [11, 5],
      ]),
      played('a', 'd', [
        [11, 5],
        [5, 11],
        [11, 5],
      ]),
      walkover('b', 'a'),
      played('b', 'c', [
        [11, 5],
        [5, 11],
        [11, 5],
      ]),
      walkover('d', 'b'),
      played('c', 'd', [
        [11, 5],
        [5, 11],
        [11, 5],
      ]),
      ...['a', 'b', 'c', 'd'].map((x) => win2(x, 'e')),
    ];
    const s = rankGroup(ids('a', 'b', 'c', 'd', 'e'), rows, 7);
    // games among a-d: a 4/3, b 4/3, d 4/4, c 3/5; then b beat a by walkover.
    expect(order(s)).toEqual(['b', 'a', 'd', 'c', 'e']);
    expect(decided(s)).toEqual({
      b: 'headToHead',
      a: 'headToHead',
      d: 'gameRatio',
      c: 'gameRatio',
      e: 'matchPoints',
    });
    expect(s.map((x) => x.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('a tie level on games is decided by the point ratio', () => {
    const rows = [
      played('a', 'b', [
        [11, 5],
        [5, 11],
        [11, 5],
      ]),
      played('b', 'c', [
        [11, 9],
        [9, 11],
        [11, 9],
      ]),
      played('c', 'a', [
        [11, 7],
        [7, 11],
        [11, 7],
      ]),
    ];
    const s = rankGroup(ids('a', 'b', 'c'), rows, 7);
    // points a 52/50, c 58/56, b 52/56
    expect(order(s)).toEqual(['a', 'c', 'b']);
    expect(decided(s)).toEqual({ a: 'pointRatio', b: 'pointRatio', c: 'pointRatio' });
  });

  const deadHeat = (): Row[] => {
    const g: GameScore[] = [
      [11, 5],
      [5, 11],
      [11, 5],
    ];
    return [played('a', 'b', g), played('b', 'c', g), played('c', 'a', g)];
  };

  /** The ruled lot: the tied ids in ascending order, shuffled by `${lotSeed}/${ids}`. */
  const lot = (lotSeed: number, tied: string[]): string[] => {
    const sorted = [...tied].sort();
    return shuffle(sorted, seededRandom(`${lotSeed}/${sorted.join(',')}`));
  };

  it('a full dead heat is decided by lot from `${lotSeed}/<sorted tied ids>`, identically across runs', () => {
    const run = (seed: number) => rankGroup(ids('c', 'a', 'b'), deadHeat(), seed);
    const first = run(41);
    expect(run(41)).toEqual(first);
    expect(order(first)).toEqual(lot(41, ['a', 'b', 'c']));
    expect(first.every((x) => x.decidedBy === 'lot')).toBe(true);
    expect(first.map((x) => x.rank)).toEqual([1, 2, 3]);
  });

  it('the lot depends on the lot seed', () => {
    const orders = new Set(
      Array.from({ length: 12 }, (_, i) =>
        order(rankGroup(ids('a', 'b', 'c'), deadHeat(), i)).join(),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it('each tie draws its own lot: resolving another tie does not change it (TR-11)', () => {
    // a and b have not met; c and d have not met. Both pairs tie on everything.
    const base = [win2('a', 'c'), win2('a', 'd'), win2('b', 'c'), win2('b', 'd')];
    const tiedTop = rankGroup(ids('a', 'b', 'c', 'd'), base, 5);
    expect(order(tiedTop).slice(0, 2)).toEqual(lot(5, ['a', 'b']));
    expect(order(tiedTop).slice(2)).toEqual(lot(5, ['c', 'd']));
    // Now a beats b: the top tie is resolved by play, the c-d lot is unchanged.
    const resolved = rankGroup(ids('a', 'b', 'c', 'd'), [...base, win2('a', 'b')], 5);
    expect(order(resolved).slice(2)).toEqual(order(tiedTop).slice(2));
    expect(resolved.slice(2).every((x) => x.decidedBy === 'lot')).toBe(true);
  });

  it('game ratio splits {a,b} from {c,d}; each pair restarts on its own match', () => {
    const rows = [
      played(
        'a',
        'c',
        [
          [11, 1],
          [11, 2],
          [9, 11],
          [11, 3],
        ],
        3,
      ),
      played(
        'c',
        'd',
        [
          [11, 1],
          [11, 2],
          [11, 3],
        ],
        3,
      ),
      played(
        'b',
        'c',
        [
          [11, 1],
          [11, 2],
          [11, 3],
        ],
        3,
      ),
      played(
        'b',
        'd',
        [
          [11, 1],
          [11, 2],
          [9, 11],
          [11, 3],
        ],
        3,
      ),
      walkover('a', 'b', 3),
      walkover('d', 'a', 3),
    ];
    const s = rankGroup(ids('d', 'c', 'b', 'a'), rows, 7);
    // all 4 match points; games a 6/4, b 6/4, c 4/6, d 4/6; a beat b, c beat d.
    expect(s.map((x) => x.matchPoints)).toEqual([4, 4, 4, 4]);
    expect(order(s)).toEqual(['a', 'b', 'c', 'd']);
    expect(decided(s)).toEqual({
      a: 'headToHead',
      b: 'headToHead',
      c: 'headToHead',
      d: 'headToHead',
    });
  });

  it('a walkover loser and a retired loser get 0 match points (TR-10, Reg 3.7.5.1)', () => {
    const rows: Row[] = [
      walkover('a', 'b'),
      {
        a: id('c'),
        b: id('a'),
        t: tallyOutcome(
          {
            kind: 'retired',
            winner: 'A',
            games: [
              [11, 8],
              [4, 2],
            ],
          },
          { gamesToWin: 2, pointsPerGame: 11 },
        ),
      },
      played('b', 'c', [
        [11, 9],
        [11, 9],
      ]),
    ];
    const s = rankGroup(ids('a', 'b', 'c'), rows, 7);
    expect(s.map((x) => [x.entryId, x.matchPoints, x.decidedBy])).toEqual([
      ['c', 3, 'matchPoints'],
      ['a', 2, 'headToHead'],
      ['b', 2, 'headToHead'],
    ]);
    expect(s[1]).toMatchObject({
      played: 2,
      won: 1,
      lost: 1,
      gamesWon: 2,
      gamesLost: 2,
      pointsWon: 10,
      pointsLost: 15,
    });
  });

  it('a withdrawn player with only walkover losses: no NaN, deterministic order', () => {
    // a beat w1 and w2 by walkover (games 4/0, points 0/0); w1 v w2 never happened (0/0 everywhere).
    const rows = [walkover('a', 'w1'), walkover('a', 'w2')];
    const run = () => rankGroup(ids('a', 'w1', 'w2'), rows, 99);
    const s = run();
    expect(run()).toEqual(s);
    expect(s[0]).toMatchObject({
      entryId: 'a',
      matchPoints: 4,
      gamesWon: 4,
      gamesLost: 0,
      pointsWon: 0,
      pointsLost: 0,
      decidedBy: 'matchPoints',
    });
    expect(s.slice(1).map((x) => [x.matchPoints, x.gamesWon, x.gamesLost, x.decidedBy])).toEqual([
      [0, 0, 2, 'lot'],
      [0, 0, 2, 'lot'],
    ]);
    for (const x of s) for (const v of Object.values(x)) expect(Number.isNaN(v)).toBe(false);
  });

  it('walkovers and a retirement in a cycle: the credited games decide', () => {
    const rows: Row[] = [
      walkover('a', 'b'),
      {
        a: id('b'),
        b: id('c'),
        t: tallyOutcome(
          {
            kind: 'retired',
            winner: 'A',
            games: [
              [5, 11],
              [6, 3],
            ],
          },
          { gamesToWin: 2, pointsPerGame: 11 },
        ),
      },
      walkover('c', 'a'),
    ];
    const s = rankGroup(ids('a', 'b', 'c'), rows, 7);
    // each 2 match points; games c 3/2, a 2/2, b 2/3 (b raised to 2 games, c keeps its game)
    expect(order(s)).toEqual(['c', 'a', 'b']);
    expect(decided(s)).toEqual({ c: 'gameRatio', a: 'gameRatio', b: 'gameRatio' });
    expect(s.map((x) => [x.pointsWon, x.pointsLost])).toEqual([
      [14, 11],
      [0, 0],
      [11, 14],
    ]);
  });

  it('an incomplete group ranks by the matches played so far', () => {
    const s = rankGroup(ids('a', 'b', 'c'), [win2('b', 'a')], 7);
    expect(s.map((x) => [x.entryId, x.played, x.matchPoints, x.decidedBy])).toEqual([
      ['b', 1, 2, 'matchPoints'],
      ['a', 1, 1, 'matchPoints'],
      ['c', 0, 0, 'matchPoints'],
    ]);
  });
});
