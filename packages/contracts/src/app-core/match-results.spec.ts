import { describe, expect, it } from 'vitest';
import {
  CorrectResultInput,
  DeleteMatchInput,
  GetMatchInput,
  ListMatchesInput,
  MatchPage,
  RecordResultInput,
  SetRatedInput,
} from './matches.js';

const leagueId = '00000000-0001-7000-8000-000000000001';
const a = '00000000-0002-7000-8000-000000000001';
const b = '00000000-0003-7000-8000-000000000001';
const played = {
  kind: 'played',
  winner: 'A',
  games: [
    [11, 7],
    [9, 11],
    [11, 5],
    [11, 8],
  ],
};

describe('RecordResultInput', () => {
  const input = { leagueId, a, b, rated: true, outcome: played };

  it('accepts a result with optional rules, playedAt and confirmation', () => {
    expect(RecordResultInput.parse(input)).toEqual(input);
    const full = {
      ...input,
      rules: { gamesToWin: 9 },
      playedAt: 5,
      confirmation: { confirmed: true },
    };
    expect(RecordResultInput.parse(full)).toEqual(full);
  });

  it('defaults rated to true, as StartMatchInput does (R13)', () => {
    const unrated = { leagueId, a, b, outcome: played };
    expect(RecordResultInput.parse(unrated)).toEqual({ ...unrated, rated: true });
  });

  it.each([
    ['a non-boolean rated', { rated: 'yes' }, 'rated'],
    ['an unknown outcome kind', { outcome: { kind: 'draw', winner: 'A' } }, 'outcome'],
    ['a negative game score', { outcome: { ...played, games: [[-1, 11]] } }, 'outcome'],
    ['a fractional playedAt', { playedAt: 1.5 }, 'playedAt'],
    ['a negative playedAt', { playedAt: -1 }, 'playedAt'],
    ['an unconfirmed confirmation', { confirmation: { confirmed: false } }, 'confirmation'],
    ['array rules', { rules: [] }, 'rules'],
  ])('rejects %s', (_n, patch, path) => {
    const r = RecordResultInput.safeParse({ ...input, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path[0]).toBe(path);
  });

  it('rejects unknown keys', () => {
    expect(RecordResultInput.safeParse({ ...input, x: 1 }).success).toBe(false);
  });
});

describe('CorrectResultInput', () => {
  const input = { matchId: a, outcome: { kind: 'walkover', winner: 'B' }, reason: 'no show' };

  it('accepts a reason of 1 to 200 characters, trimmed', () => {
    expect(CorrectResultInput.parse({ ...input, reason: '  no show ' })).toEqual(input);
    expect(CorrectResultInput.safeParse({ ...input, reason: 'x'.repeat(200) }).success).toBe(true);
  });

  it.each([
    ['an empty reason', { reason: '  ' }],
    ['a reason of 201 characters', { reason: 'x'.repeat(201) }],
    ['a missing outcome', { outcome: undefined }],
  ])('rejects %s', (_n, patch) => {
    expect(CorrectResultInput.safeParse({ ...input, ...patch }).success).toBe(false);
  });

  it('leaves the reason optional: only a live match keeps one (its log), so the use case asks for it there', () => {
    const noReason = { matchId: a, outcome: { kind: 'walkover', winner: 'B' } };
    expect(CorrectResultInput.parse(noReason)).toEqual(noReason);
  });
});

describe('SetRatedInput, DeleteMatchInput, GetMatchInput', () => {
  it('take a match id', () => {
    expect(SetRatedInput.parse({ matchId: a, rated: false })).toEqual({ matchId: a, rated: false });
    expect(DeleteMatchInput.parse({ matchId: a })).toEqual({ matchId: a });
    expect(GetMatchInput.parse({ matchId: a })).toEqual({ matchId: a });
  });

  it('reject a missing id or flag', () => {
    expect(SetRatedInput.safeParse({ matchId: a }).success).toBe(false);
    expect(DeleteMatchInput.safeParse({ matchId: '' }).success).toBe(false);
    expect(GetMatchInput.safeParse({}).success).toBe(false);
  });
});

describe('ListMatchesInput', () => {
  it('defaults limit to 50', () => {
    expect(ListMatchesInput.parse({ leagueId })).toEqual({ leagueId, limit: 50 });
  });

  it('lists one player across leagues when no league is given (MT-5)', () => {
    expect(ListMatchesInput.parse({ playerId: a })).toEqual({ playerId: a, limit: 50 });
  });

  it('needs a league or a player', () => {
    const r = ListMatchesInput.safeParse({ rated: true });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['leagueId']);
  });

  it('accepts every filter and a cursor', () => {
    const full = { leagueId, playerId: a, rated: false, from: 1, to: 1, limit: 200, before: b };
    expect(ListMatchesInput.parse(full)).toEqual(full);
  });

  it.each([
    ['a limit of 0', { limit: 0 }, 'limit'],
    ['a limit of 201', { limit: 201 }, 'limit'],
    ['a negative from', { from: -1 }, 'from'],
    ['an empty cursor', { before: '' }, 'before'],
  ])('rejects %s', (_n, patch, path) => {
    const r = ListMatchesInput.safeParse({ leagueId, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([path]);
  });

  it('rejects a period whose from is after its to', () => {
    const r = ListMatchesInput.safeParse({ leagueId, from: 2, to: 1 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['from']);
  });
});

describe('MatchPage', () => {
  it('carries the matches and the cursor of the next page', () => {
    expect(MatchPage.safeParse({ matches: [], next: null }).success).toBe(true);
    expect(MatchPage.safeParse({ matches: [], next: a }).success).toBe(true);
    expect(MatchPage.safeParse({ matches: [] }).success).toBe(false);
  });
});
