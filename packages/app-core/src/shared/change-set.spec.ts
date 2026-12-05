import { describe, expect, it } from 'vitest';
import { contractFixtures } from '../testing/store-contract-fixtures.js';
import { ChangeSet } from './change-set.js';

describe('ChangeSet', () => {
  it('puts: whether the set writes a record, not merely checks or removes it', () => {
    const f = contractFixtures();
    const [ann, bob] = [f.player(), f.player()];
    const set = ChangeSet.empty
      .expect('player', bob.id, 1)
      .remove('league', ann.id, 1)
      .put('player', ann, null);
    expect(set.puts('player', ann.id)).toBe(true);
    expect(set.puts('player', bob.id)).toBe(false);
    expect(set.puts('league', ann.id)).toBe(false);
  });

  const f = contractFixtures();

  it('sets version 1 on a new record and expectedVersion + 1 on an update', () => {
    const ann = f.player();
    const set = ChangeSet.empty.put('player', ann, null).put('player', ann, 4);
    expect(set.changes).toEqual([
      { op: 'put', kind: 'player', record: { ...ann, version: 1 }, expectedVersion: null },
      { op: 'put', kind: 'player', record: { ...ann, version: 5 }, expectedVersion: 4 },
    ]);
  });

  it('overrides a version the draft carries', () => {
    const ann = { ...f.player(), version: 9 };
    const [change] = ChangeSet.empty.put('player', ann, 2).changes;
    expect(change).toMatchObject({ record: { version: 3 } });
  });

  it('is empty only without changes', () => {
    expect(ChangeSet.empty.isEmpty).toBe(true);
    expect(ChangeSet.empty.put('player', f.player(), null).isEmpty).toBe(false);
  });

  it('is immutable: every call returns a new set', () => {
    const ann = f.player();
    const one = ChangeSet.empty.put('player', ann, null);
    const two = one.remove('player', ann.id, 1);
    expect(ChangeSet.empty.changes).toEqual([]);
    expect(one.changes).toHaveLength(1);
    expect(two.changes).toEqual([
      one.changes[0],
      { op: 'remove', kind: 'player', id: ann.id, expectedVersion: 1 },
    ]);
    expect(Object.isFrozen(two.changes)).toBe(true);
  });

  it('replaces a league scope with records at version 1', () => {
    const [league, ann] = [f.leagueId(), f.playerId()];
    const row = f.standing(league, ann, 1500);
    const set = ChangeSet.empty.replaceScope('ratingStanding', league, [row]);
    expect(set.changes).toEqual([
      {
        op: 'replaceScope',
        kind: 'ratingStanding',
        leagueId: league,
        records: [{ ...row, version: 1 }],
      },
    ]);
  });

  it('rejects a scoped record of another league', () => {
    const [league, other, ann] = [f.leagueId(), f.leagueId(), f.playerId()];
    const row = f.standing(other, ann, 1500);
    expect(() => ChangeSet.empty.replaceScope('ratingStanding', league, [row])).toThrow(RangeError);
  });

  it('rejects a scope that repeats an id', () => {
    const [league, ann] = [f.leagueId(), f.playerId()];
    const twice = [f.standing(league, ann, 1500), f.standing(league, ann, 1501)];
    expect(() => ChangeSet.empty.replaceScope('ratingStanding', league, twice)).toThrow(
      new RangeError(`replaceScope(ratingStanding, ${league}): id ${league}:${ann} repeats`),
    );
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects expectedVersion %s', (v) => {
    const ann = f.player();
    expect(() => ChangeSet.empty.put('player', ann, v)).toThrow(RangeError);
    expect(() => ChangeSet.empty.remove('player', ann.id, v)).toThrow(RangeError);
    expect(() => ChangeSet.empty.expect('player', ann.id, v)).toThrow(RangeError);
  });

  it('records a read check that writes nothing', () => {
    const ann = f.player();
    const set = ChangeSet.empty.expect('player', ann.id, 3);
    expect(set.isEmpty).toBe(false);
    expect(set.changes).toEqual([{ op: 'expect', kind: 'player', id: ann.id, expectedVersion: 3 }]);
  });
});
