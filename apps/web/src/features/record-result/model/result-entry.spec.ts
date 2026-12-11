import { describe, expect, it } from 'vitest';
import { BO3 } from '../../../test-utils/live-state';
import { checkEntries, withValue, type Entry } from './result-entry';

describe('checkEntries', () => {
  it('one empty row to start', () => {
    expect(checkEntries(BO3, [])).toMatchObject({
      rows: [[null, null]],
      total: { A: 0, B: 0 },
      error: null,
      outcome: null,
    });
  });

  it('adds a row while the match is undecided, none once it is won', () => {
    expect(checkEntries(BO3, [[11, 7]]).rows).toHaveLength(2);
    expect(
      checkEntries(BO3, [
        [11, 7],
        [11, 5],
      ]).rows,
    ).toHaveLength(2);
  });

  it('reports the domain problem for its row and counts only the accepted games', () => {
    const check = checkEntries(BO3, [
      [11, 7],
      [11, 10],
    ]);
    expect(check.error).toEqual({ row: 1, problem: 'margin' });
    expect(check.total).toEqual({ A: 1, B: 0 });
    expect(check.rows).toHaveLength(2);
    expect(check.outcome).toBeNull();
  });

  it('a half-typed row holds the outcome back and is not judged yet', () => {
    const entries: Entry[] = [
      [11, 7],
      [11, 5],
      [9, null],
    ];
    const check = checkEntries(BO3, entries);
    expect(check.error).toBeNull();
    expect(check.outcome).toBeNull();
  });

  it('drops empty rows at the end', () => {
    expect(
      checkEntries(BO3, [
        [11, 7],
        [11, 5],
        [null, null],
      ]).outcome,
    ).toEqual({
      kind: 'played',
      winner: 'A',
      games: [
        [11, 7],
        [11, 5],
      ],
    });
  });
});

describe('withValue', () => {
  it('extends the rows when the added empty row is typed into', () => {
    expect(withValue([[11, 7]], 1, 'B', 4)).toEqual([
      [11, 7],
      [null, 4],
    ]);
  });
});
