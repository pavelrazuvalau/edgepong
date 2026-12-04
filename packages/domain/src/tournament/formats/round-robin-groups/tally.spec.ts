import { describe, expect, it } from 'vitest';
import { tallyOutcome, type TallyRules } from './tally.js';

const r2: TallyRules = { gamesToWin: 2, pointsPerGame: 11 };
const r3: TallyRules = { gamesToWin: 3, pointsPerGame: 11 };
const legacy: TallyRules = { gamesToWin: 2, pointsPerGame: 21 };

describe('tallyOutcome', () => {
  it('played: winner 2, loser 1 match points; games and points as played', () => {
    const t = tallyOutcome(
      {
        kind: 'played',
        winner: 'B',
        games: [
          [11, 9],
          [7, 11],
          [12, 14],
        ],
      },
      r2,
    );
    expect(t).toEqual({
      winner: 'B',
      matchPoints: { A: 1, B: 2 },
      games: { A: 1, B: 2 },
      points: { A: 30, B: 34 },
    });
  });

  it('walkover: loser 0 match points, winner gamesToWin games, 0 points both (TR-10)', () => {
    expect(tallyOutcome({ kind: 'walkover', winner: 'A' }, r3)).toEqual({
      winner: 'A',
      matchPoints: { A: 2, B: 0 },
      games: { A: 3, B: 0 },
      points: { A: 0, B: 0 },
    });
  });

  it('retired: loser 0 match points, completed games kept, winner raised to gamesToWin, partial points counted', () => {
    const t = tallyOutcome(
      {
        kind: 'retired',
        winner: 'A',
        games: [
          [5, 11],
          [11, 3],
          [4, 6],
        ],
      },
      r3,
    );
    expect(t).toEqual({
      winner: 'A',
      matchPoints: { A: 2, B: 0 },
      games: { A: 3, B: 1 },
      points: { A: 20, B: 20 },
    });
  });

  it('retired after a finished last game: that game counts for its winner', () => {
    const t = tallyOutcome(
      {
        kind: 'retired',
        winner: 'B',
        games: [
          [11, 7],
          [9, 11],
          [11, 13],
        ],
      },
      r3,
    );
    expect(t.games).toEqual({ A: 1, B: 3 });
    const loserWonLast = tallyOutcome(
      {
        kind: 'retired',
        winner: 'B',
        games: [
          [7, 11],
          [11, 9],
        ],
      },
      r3,
    );
    expect(loserWonLast.games).toEqual({ A: 1, B: 3 });
  });

  it('a partial last game led by the loser is not a game won', () => {
    const t = tallyOutcome(
      {
        kind: 'disqualified',
        winner: 'B',
        games: [[8, 2]],
      },
      r2,
    );
    expect(t).toEqual({
      winner: 'B',
      matchPoints: { A: 0, B: 2 },
      games: { A: 0, B: 2 },
      points: { A: 8, B: 2 },
    });
  });

  it('retired before any game: like a walkover with no points', () => {
    expect(tallyOutcome({ kind: 'retired', winner: 'A', games: [] }, r2)).toEqual({
      winner: 'A',
      matchPoints: { A: 2, B: 0 },
      games: { A: 2, B: 0 },
      points: { A: 0, B: 0 },
    });
  });

  it('21-point games: a finished 21-x last game counts, a partial 11-x does not', () => {
    const finished = tallyOutcome({ kind: 'retired', winner: 'B', games: [[21, 15]] }, legacy);
    expect(finished.games).toEqual({ A: 1, B: 2 });
    const partial = tallyOutcome({ kind: 'retired', winner: 'B', games: [[11, 5]] }, legacy);
    expect(partial).toMatchObject({ games: { A: 0, B: 2 }, points: { A: 11, B: 5 } });
  });
});
