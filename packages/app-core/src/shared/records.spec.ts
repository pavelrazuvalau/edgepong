import { describe, expect, expectTypeOf, it } from 'vitest';
import { contractFixtures } from '../testing/store-contract-fixtures.js';
import { RECORD_KINDS, RECORD_SCHEMAS, type RecordKind } from './records.js';

describe('record catalog', () => {
  it('has the kinds of spec 4a §5.1', () => {
    expectTypeOf<RecordKind>().toEqualTypeOf<
      | 'player'
      | 'localProfile'
      | 'league'
      | 'membership'
      | 'match'
      | 'matchEvent'
      | 'leagueHistory'
      | 'ratingEntry'
      | 'ratingStanding'
      | 'ratingState'
    >();
    expect([...RECORD_KINDS].sort()).toEqual(Object.keys(RECORD_SCHEMAS).sort());
  });
});

describe('record schemas', () => {
  const f = contractFixtures();
  const [league, ann, bob] = [f.leagueId(), f.playerId(), f.playerId()];
  const match = { ...f.match(league, [ann, bob], 100), version: 1 };
  const issuesOf = (value: unknown) => {
    const parsed = RECORD_SCHEMAS.match.safeParse(value);
    return parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.'));
  };

  it('accepts a valid match', () => expect(issuesOf(match)).toEqual([]));

  it('requires players to repeat [a, b]', () => {
    expect(issuesOf({ ...match, players: [bob, ann] })).toEqual(['players']);
  });

  it('rejects a match of a player against themself', () => {
    expect(issuesOf({ ...match, b: ann, players: [ann, ann] })).toEqual(['b']);
  });

  it.each([
    ['live', { kind: 'walkover', winner: 'A' }, ['outcome']],
    ['live', null, []],
    ['finished', null, ['outcome']],
    ['abandoned', null, []],
    ['abandoned', { kind: 'walkover', winner: 'B' }, []],
  ])('status %s with outcome %j → issues %j', (status, outcome, issues) => {
    expect(issuesOf({ ...match, status, outcome })).toEqual(issues);
  });

  it('rejects an untrimmed display name and an unknown field', () => {
    const player = { ...f.player(), version: 1 };
    expect(RECORD_SCHEMAS.player.safeParse(player).success).toBe(true);
    expect(RECORD_SCHEMAS.player.safeParse({ ...player, displayName: 'Ann ' }).success).toBe(false);
    expect(RECORD_SCHEMAS.player.safeParse({ ...player, extra: 1 }).success).toBe(false);
  });

  it('keys rating rows by their owners', () => {
    const standing = { ...f.standing(league, ann, 1500), version: 1 };
    expect(RECORD_SCHEMAS.ratingStanding.safeParse(standing).success).toBe(true);
    const moved = { ...standing, playerId: bob };
    expect(RECORD_SCHEMAS.ratingStanding.safeParse(moved).success).toBe(false);
  });
});
