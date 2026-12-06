import { describe, expect, expectTypeOf, it } from 'vitest';
import { contractFixtures } from '../testing/store-contract-fixtures.js';
import { RECORD_KINDS, RECORD_SCHEMAS, type RecordKind } from './records.js';

describe('record catalog', () => {
  it('has the kinds of spec 4a §5.1 and 4b §4.1', () => {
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
      | 'tournament'
      | 'tournamentEntry'
      | 'tournamentHistory'
    >();
    expect([...RECORD_KINDS].sort()).toEqual(Object.keys(RECORD_SCHEMAS).sort());
  });
});

describe('record schemas', () => {
  const f = contractFixtures();
  const [league, ann, bob] = [f.leagueId(), f.playerId(), f.playerId()];
  const match = { ...f.match(league, [ann, bob], 100), version: 1 };
  const link = { tournamentId: f.tournamentId(), fixtureId: 'ko-r1-m1' };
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
    ['voided', null, []],
    ['voided', { kind: 'walkover', winner: 'B' }, []],
  ])('status %s with outcome %j → issues %j', (status, outcome, issues) => {
    const endedAt = outcome === null ? null : 100;
    const linked = status === 'voided' ? { tournament: link } : {};
    expect(issuesOf({ ...match, status, outcome, endedAt, ...linked })).toEqual(issues);
  });

  it('voids only a tournament match (S11: a league match is deleted, never voided)', () => {
    const voided = { ...match, status: 'voided', outcome: null, endedAt: null };
    expect(issuesOf(voided)).toEqual(['status']);
    expect(issuesOf({ ...voided, tournament: link })).toEqual([]);
  });

  it('has an end time exactly when it has an outcome (TR-12: the time a result orders out times)', () => {
    expect(match).toMatchObject({ endedAt: 100 });
    expect(issuesOf({ ...match, endedAt: null })).toEqual(['endedAt']);
    const live = { ...match, status: 'live', outcome: null, confirmation: null };
    expect(issuesOf({ ...live, endedAt: null })).toEqual([]);
    expect(issuesOf({ ...live, endedAt: 100 })).toEqual(['endedAt']);
    const withoutField = Object.fromEntries(Object.entries(match).filter(([k]) => k !== 'endedAt'));
    expect(issuesOf(withoutField)).toEqual(['endedAt']);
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

  it('links a match to a tournament fixture or to none', () => {
    const tournamentId = f.tournamentId();
    const link = { tournamentId, fixtureId: 'ko-r1-m1' };
    expect(issuesOf({ ...match, tournament: link })).toEqual([]);
    expect(issuesOf({ ...match, tournament: { ...link, fixtureId: '' } })).toEqual([
      'tournament.fixtureId',
    ]);
    expect(issuesOf({ ...match, tournament: { ...link, fixtureId: 'x'.repeat(65) } })).toEqual([
      'tournament.fixtureId',
    ]);
    expect(issuesOf({ ...match, tournament: { ...link, tournamentId: 'cup' } })).toEqual([
      'tournament.tournamentId',
    ]);
    const v1Match = Object.fromEntries(Object.entries(match).filter(([k]) => k !== 'tournament'));
    expect(issuesOf(v1Match)).toEqual(['tournament']);
  });
});

describe('tournament record schemas', () => {
  const f = contractFixtures();
  const [league, ann] = [f.leagueId(), f.playerId()];
  const cup = { ...f.tournament(league, ann), version: 1 };
  const issuesOf = (value: unknown) => {
    const parsed = RECORD_SCHEMAS.tournament.safeParse(value);
    return parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.'));
  };

  it('accepts a drawn tournament and a draft without a draw or dates', () => {
    expect(issuesOf(cup)).toEqual([]);
    const draft = { ...cup, status: 'draft', draw: null, startsOn: null, endsOn: null };
    expect(issuesOf(draft)).toEqual([]);
  });

  it.each([
    ['draft', { method: 'random', seed: 's', at: 1 }, ['draw']],
    ['drawn', null, ['draw']],
    ['cancelled', null, ['draw']],
    ['cancelled', { method: 'rating', seed: 's', at: 1 }, []],
  ])('status %s with draw %j → issues %j', (status, draw, issues) => {
    expect(issuesOf({ ...cup, status, draw })).toEqual(issues);
  });

  it.each([
    ['2026-12-02', '2026-12-01', ['endsOn']],
    ['2026-12-01', '2026-12-01', []],
    ['2026-12-01', null, []],
    [null, '2026-12-01', []],
    ['1 Dec', null, ['startsOn']],
    ['2026-02-29', null, ['startsOn']],
    [null, '2026-04-31', ['endsOn']],
    ['2028-02-29', null, []],
  ])('starts on %j, ends on %j → issues %j', (startsOn, endsOn, issues) => {
    expect(issuesOf({ ...cup, startsOn, endsOn })).toEqual(issues);
  });

  it('rejects an untrimmed name, a bad plan and an unknown field', () => {
    expect(issuesOf({ ...cup, name: ' Cup' })).toEqual(['name']);
    expect(issuesOf({ ...cup, plan: { stages: [] } })).toEqual(['plan.stages']);
    expect(issuesOf({ ...cup, extra: 1 })).toEqual(['']);
  });

  it.each([
    [null, null, []],
    [1, null, []],
    [1, 5, []],
    [null, 5, ['withdrawnAt']],
    [0, null, ['seed']],
  ])('entry with seed %j, withdrawn at %j → issues %j', (seed, withdrawnAt, issues) => {
    const entry = { ...f.tournamentEntry(cup.id, ann), version: 1, seed, withdrawnAt };
    const parsed = RECORD_SCHEMAS.tournamentEntry.safeParse(entry);
    expect(parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.'))).toEqual(issues);
  });

  it('keys a tournament history by the tournament id', () => {
    const history = { ...f.tournamentHistory(cup.id), version: 3 };
    expect(RECORD_SCHEMAS.tournamentHistory.safeParse(history).success).toBe(true);
    const unbranded = { ...history, id: 'cup' };
    expect(RECORD_SCHEMAS.tournamentHistory.safeParse(unbranded).success).toBe(false);
  });
});
