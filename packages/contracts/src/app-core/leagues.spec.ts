import { describe, expect, it } from 'vitest';
import {
  CreateLeagueInput,
  EloParams,
  LeagueView,
  ListMembersInput,
  MemberInput,
  MemberView,
  UpdateLeagueSettingsInput,
} from './leagues.js';

const id = '00000000-0001-7000-8000-000000000001';
const player = { id, displayName: 'Ann', color: '#aabbcc', initials: 'A', isMe: true };
const elo = { initialRating: 1500, provisionalK: 40, provisionalMatches: 10, k: 20 };

describe('CreateLeagueInput', () => {
  it('trims the name and leaves rules and params optional', () => {
    expect(CreateLeagueInput.parse({ name: '  Office  ' })).toEqual({ name: 'Office' });
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['61 chars', 'x'.repeat(61)],
  ])('rejects a %s name', (_n, name) => {
    expect(CreateLeagueInput.safeParse({ name }).success).toBe(false);
  });

  it('accepts 60 chars', () => {
    expect(CreateLeagueInput.safeParse({ name: 'x'.repeat(60) }).success).toBe(true);
  });

  it('passes rules and params through unjudged: the domain validates their values', () => {
    const r = CreateLeagueInput.parse({
      name: 'L',
      defaultRules: { gamesToWin: 9 },
      eloParams: { k: 0 },
    });
    expect(r.defaultRules).toEqual({ gamesToWin: 9 });
    expect(r.eloParams).toEqual({ k: 0 });
  });

  it.each([
    ['array', []],
    ['string', 'x'],
    ['null', null],
  ])('rejects %s rules', (_n, defaultRules) => {
    expect(CreateLeagueInput.safeParse({ name: 'L', defaultRules }).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(CreateLeagueInput.safeParse({ name: 'L', x: 1 }).success).toBe(false);
  });
});

describe('UpdateLeagueSettingsInput', () => {
  it('needs at least one setting', () => {
    expect(UpdateLeagueSettingsInput.safeParse({ leagueId: id }).success).toBe(false);
    expect(UpdateLeagueSettingsInput.safeParse({ leagueId: id, name: 'N' }).success).toBe(true);
    expect(UpdateLeagueSettingsInput.safeParse({ leagueId: id, eloParams: elo }).success).toBe(
      true,
    );
  });

  it('needs a league id', () => {
    expect(UpdateLeagueSettingsInput.safeParse({ leagueId: '', name: 'N' }).success).toBe(false);
  });
});

describe('MemberInput', () => {
  it('needs both ids', () => {
    expect(MemberInput.safeParse({ leagueId: id, playerId: id }).success).toBe(true);
    expect(MemberInput.safeParse({ leagueId: id }).success).toBe(false);
  });
});

describe('ListMembersInput', () => {
  it('needs a non-empty league id and nothing else', () => {
    expect(ListMembersInput.parse({ leagueId: id })).toEqual({ leagueId: id });
    expect(ListMembersInput.safeParse({ leagueId: '' }).success).toBe(false);
    expect(ListMembersInput.safeParse({ leagueId: id, extra: 1 }).success).toBe(false);
  });
});

describe('views', () => {
  it('LeagueView allows a null myRole and rejects an unknown one', () => {
    const rules = {
      gamesToWin: 3,
      pointsPerGame: 11,
      winBy: 2,
      servesPerTurn: 2,
      deuceServesPerTurn: 1,
      swapEndsInDecider: true,
    };
    const base = { id, name: 'L', defaultRules: rules, eloParams: elo };
    expect(LeagueView.safeParse({ ...base, myRole: null }).success).toBe(true);
    expect(LeagueView.safeParse({ ...base, myRole: 'owner' }).success).toBe(true);
    expect(LeagueView.safeParse({ ...base, myRole: 'boss' }).success).toBe(false);
  });

  it('MemberView carries the player, role and active flag', () => {
    expect(MemberView.safeParse({ player, role: 'player', active: false }).success).toBe(true);
    expect(MemberView.safeParse({ player, role: 'player' }).success).toBe(false);
  });

  it('EloParams enforces the ranges', () => {
    expect(EloParams.safeParse(elo).success).toBe(true);
    expect(EloParams.safeParse({ ...elo, k: 0 }).success).toBe(false);
  });
});
