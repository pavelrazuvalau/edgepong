import { describe, expect, it } from 'vitest';
import {
  LeaderboardInput,
  LeaderboardView,
  PlayerRatingHistoryInput,
  PlayerRatingHistoryView,
  RecordKind,
  RefreshRatingInput,
  RefreshRatingOutput,
  VerifyInput,
  VerifyView,
} from './rating.js';

const leagueId = '00000000-0001-7000-8000-000000000002';
const playerId = '00000000-0001-7000-8000-000000000001';
const player = { id: playerId, displayName: 'Ann', color: '#aabbcc', initials: 'A', isMe: true };

describe('RefreshRatingInput', () => {
  it('defaults full to false', () => {
    expect(RefreshRatingInput.parse({ leagueId })).toEqual({ leagueId, full: false });
  });

  it('keeps full: true', () => {
    expect(RefreshRatingInput.parse({ leagueId, full: true }).full).toBe(true);
  });

  it.each([
    ['an empty league id', { leagueId: '' }, 'leagueId'],
    ['a non-boolean full', { leagueId, full: 'yes' }, 'full'],
    ['an unknown key', { leagueId, force: true }, ''],
  ])('rejects %s', (_name, input, path) => {
    const r = RefreshRatingInput.safeParse(input);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path.join('.')).toBe(path);
  });

  it('RefreshRatingOutput carries refreshed', () => {
    expect(RefreshRatingOutput.parse({ refreshed: false })).toEqual({ refreshed: false });
    expect(RefreshRatingOutput.safeParse({}).success).toBe(false);
  });
});

describe('league and player inputs', () => {
  it('LeaderboardInput and VerifyInput need a league id', () => {
    expect(LeaderboardInput.parse({ leagueId })).toEqual({ leagueId });
    expect(VerifyInput.parse({ leagueId })).toEqual({ leagueId });
    expect(LeaderboardInput.safeParse({ leagueId: '' }).success).toBe(false);
    expect(VerifyInput.safeParse({}).success).toBe(false);
  });

  it('PlayerRatingHistoryInput needs a league and a player', () => {
    expect(PlayerRatingHistoryInput.parse({ leagueId, playerId })).toEqual({ leagueId, playerId });
    const r = PlayerRatingHistoryInput.safeParse({ leagueId });
    expect(r.error?.issues[0]?.path).toEqual(['playerId']);
  });
});

describe('LeaderboardView', () => {
  const row = { player, rating: 1516, ratedMatches: 1, lastDelta: 16 };

  it('accepts a row', () => {
    expect(LeaderboardView.parse({ leagueId, fresh: true, rows: [row] }).rows).toEqual([row]);
  });

  it.each([
    ['a fractional rating', { rating: 1516.5 }, 'rating'],
    ['zero rated matches', { ratedMatches: 0 }, 'ratedMatches'],
    ['a fractional delta', { lastDelta: 0.5 }, 'lastDelta'],
  ])('rejects %s', (_name, patch, field) => {
    const r = LeaderboardView.safeParse({ leagueId, fresh: false, rows: [{ ...row, ...patch }] });
    expect(r.error?.issues[0]?.path).toEqual(['rows', 0, field]);
  });

  it('rejects an empty league id', () => {
    expect(LeaderboardView.safeParse({ leagueId: '', fresh: true, rows: [] }).success).toBe(false);
  });
});

describe('PlayerRatingHistoryView', () => {
  it('accepts entries with a negative delta', () => {
    const entry = { matchId: 'm', playedAt: 0, before: 1500, after: 1484, delta: -16 };
    expect(PlayerRatingHistoryView.parse({ fresh: true, entries: [entry] }).entries).toEqual([
      entry,
    ]);
  });

  it('rejects a negative playedAt', () => {
    const entry = { matchId: 'm', playedAt: -1, before: 1500, after: 1500, delta: 0 };
    expect(PlayerRatingHistoryView.safeParse({ fresh: true, entries: [entry] }).success).toBe(
      false,
    );
  });
});

describe('VerifyView', () => {
  it('accepts mismatches of level 1 and 2', () => {
    const mismatches = [
      { level: 1, kind: 'match', id: 'm' },
      { level: 2, kind: 'ratingStanding', id: 's' },
    ];
    expect(VerifyView.parse({ leagueId, ok: false, fresh: true, mismatches }).mismatches).toEqual(
      mismatches,
    );
  });

  it('needs fresh: a stale projection is told apart from a corrupt one', () => {
    expect(VerifyView.safeParse({ leagueId, ok: true, mismatches: [] }).success).toBe(false);
    expect(VerifyView.parse({ leagueId, ok: false, fresh: false, mismatches: [] }).fresh).toBe(
      false,
    );
  });

  it('rejects an empty league id', () => {
    const r = VerifyView.safeParse({ leagueId: '', ok: true, fresh: true, mismatches: [] });
    expect(r.success).toBe(false);
  });

  it('rejects level 3 and an unknown record kind', () => {
    const bad = (m: object) =>
      VerifyView.safeParse({ leagueId, ok: false, fresh: true, mismatches: [m] });
    expect(bad({ level: 3, kind: 'match', id: 'm' }).success).toBe(false);
    expect(bad({ level: 1, kind: 'game', id: 'm' }).success).toBe(false);
  });

  it('RecordKind lists every stored record kind', () => {
    expect(RecordKind.options).toEqual([
      'player',
      'localProfile',
      'league',
      'membership',
      'match',
      'matchEvent',
      'leagueHistory',
      'ratingEntry',
      'ratingStanding',
      'ratingState',
      'tournament',
      'tournamentEntry',
      'tournamentHistory',
    ]);
  });
});
