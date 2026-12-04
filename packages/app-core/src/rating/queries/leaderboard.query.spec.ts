import type { MatchId } from '@edgepong/domain';
import { DEFAULT_ELO_PARAMS, eloCalculator } from '@edgepong/domain/rating';
import { describe, expect, it } from 'vitest';
import { addMember, removeMember, updateLeagueSettings } from '../../leagues/index.js';
import { renamePlayer } from '../../players/index.js';
import { appError } from '../../shared/app-core-error.js';
import {
  commitsTogether,
  leagueWithTwo,
  OPPONENT_ID,
  recordJ3,
} from '../../testing/match-fixtures.js';
import {
  insert,
  refresh,
  removeRecord,
  seedMember,
  storedRating,
} from '../../testing/rating-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { ratingEntryId } from '../rating-entry.record.js';
import { ratingStandingId } from '../rating-standing.record.js';
import { refreshRating } from '../commands/refresh-rating.command.js';
import { leaderboard } from './leaderboard.query.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const board = async (s: Setup) => {
  const r = await leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId });
  if (!r.ok) throw new Error(`leaderboard: ${r.error.code}`);
  return r.value;
};

const view = (n: number, id: string) => ({
  id,
  displayName: `Player ${n}`,
  color: '#aabbcc',
  initials: `P${n}`,
  isMe: false,
});

describe('rating.leaderboard (RT-3)', () => {
  it('two rated matches: the rows of a hand-computed recompute, lastDelta of the latest match', async () => {
    const s = await leagueWithTwo();
    // Recorded latest first, so storage order (by id) is not play order.
    const later = await recordJ3(s, { playedAt: 2000 });
    const earlier = await recordJ3(s, { playedAt: 1000 });
    await refresh(s);

    const computed = eloCalculator.recompute({
      params: DEFAULT_ELO_PARAMS,
      start: [],
      matches: [
        { matchId: earlier as MatchId, playedAt: 1000, a: ACTOR_ID, b: OPPONENT_ID, winner: 'A' },
        { matchId: later as MatchId, playedAt: 2000, a: ACTOR_ID, b: OPPONENT_ID, winner: 'A' },
      ],
    });
    expect(computed).toMatchObject({
      ok: true,
      value: {
        standings: [
          { playerId: ACTOR_ID, rating: 1538, ratedMatches: 2 },
          { playerId: OPPONENT_ID, rating: 1462, ratedMatches: 2 },
        ],
      },
    });
    expect(await board(s)).toEqual({
      leagueId: s.leagueId,
      fresh: true,
      rows: [
        { player: view(1, ACTOR_ID), rating: 1538, ratedMatches: 2, lastDelta: 18 },
        { player: view(2, OPPONENT_ID), rating: 1462, ratedMatches: 2, lastDelta: -18 },
      ],
    });
  });

  it('a friendly match changes nothing', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    const before = await board(s);
    await recordJ3(s, { rated: false });
    expect(await board(s)).toEqual(before);
  });

  it('a removed member leaves the leaderboard; their entries stay stored', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: OPPONENT_ID });

    expect((await board(s)).rows.map((r) => r.player.id)).toEqual([ACTOR_ID]);
    const { entries } = await storedRating(s);
    expect(entries.filter((e) => e.playerId === OPPONENT_ID)).toHaveLength(1);
  });

  it('a member removed and added back keeps the rating; the watermark does not move', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    const before = await board(s);
    const { state } = await storedRating(s);
    const history = () => s.deps.store.read((tx) => tx.get('leagueHistory', s.leagueId));
    const version = (await history())?.version;
    const member = { leagueId: s.leagueId, playerId: OPPONENT_ID };
    expect((await removeMember(s.deps)(s.ctx, member)).ok).toBe(true);
    expect((await addMember(s.deps)(s.ctx, member)).ok).toBe(true);

    expect(await board(s)).toEqual(before);
    expect(before).toMatchObject({ fresh: true });
    expect((await history())?.version).toBe(version);
    expect((await storedRating(s)).state).toEqual(state);
  });

  it('a stale projection (history bumped, no refresh) is fresh: false with the rows of a full recompute', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s, { playedAt: 1000 });
    await refresh(s);
    await recordJ3(s, { playedAt: 2000 });

    const stale = await board(s);
    expect(stale.fresh).toBe(false);
    expect(stale.rows.map((r) => [r.rating, r.ratedMatches, r.lastDelta])).toEqual([
      [1538, 2, 18],
      [1462, 2, -18],
    ]);
    await refresh(s);
    expect(await board(s)).toEqual({ ...stale, fresh: true });
  });

  it('a result committed between the read and the commit of a refresh leaves the board fresh: false', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s, { playedAt: 1000 });
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };

    const [refreshed] = await Promise.all([
      refreshRating(deps)(s.ctx, { leagueId: s.leagueId }),
      recordJ3({ ...s, deps }, { playedAt: 2000 }),
    ]);
    expect(refreshed).toMatchObject({ ok: true, value: { value: { refreshed: true } } });
    const after = await board(s);
    expect(after.fresh).toBe(false);
    expect(after.rows.map((r) => r.ratedMatches)).toEqual([2, 2]);
    await refresh(s);
    expect(await board(s)).toEqual({ ...after, fresh: true });
  });

  it('a stale league without any refresh is computed in memory', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    expect(await board(s)).toMatchObject({
      fresh: false,
      rows: [{ rating: 1520 }, { rating: 1480 }],
    });
    expect((await storedRating(s)).state).toBeUndefined();
  });

  it('a params change makes it stale', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    await updateLeagueSettings(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      eloParams: { ...DEFAULT_ELO_PARAMS, provisionalK: 30 },
    });
    expect(await board(s)).toMatchObject({
      fresh: false,
      rows: [{ rating: 1515 }, { rating: 1485 }],
    });
  });

  it('a league without history is fresh and empty', async () => {
    const s = await leagueWithTwo();
    expect(await board(s)).toEqual({ leagueId: s.leagueId, fresh: true, rows: [] });
  });

  it('sorts by rating desc, then display name, then player id; members without matches are left out', async () => {
    const s = await leagueWithTwo();
    const p3 = await seedMember(s, 3);
    const p4 = await seedMember(s, 4);
    await seedMember(s, 5);
    const rename = (playerId: string, displayName: string) =>
      renamePlayer(s.deps)(s.ctx, { playerId, displayName });
    await rename(ACTOR_ID, 'Zed');
    await rename(p4, 'Amy');
    await rename(OPPONENT_ID, 'Same');
    await rename(p3, 'Same');
    await recordJ3(s, { a: p4, b: p3 });
    await recordJ3(s, { a: ACTOR_ID, b: OPPONENT_ID });

    const rows = (await board(s)).rows.map((r) => [r.player.displayName, r.rating, r.player.id]);
    expect(rows).toEqual([
      ['Amy', 1520, p4],
      ['Zed', 1520, ACTOR_ID],
      ['Same', 1480, OPPONENT_ID],
      ['Same', 1480, p3],
    ]);
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await leaderboard(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });

  it('a rated match whose player record is missing is STORAGE_CORRUPTED', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await removeRecord(s.deps.store, 'player', OPPONENT_ID);
    await expect(leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: OPPONENT_ID },
    });
  });

  it('a rated match of a player without a membership is STORAGE_CORRUPTED', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    const membership = await s.deps.store.read((tx) =>
      tx.byIndex('membership', 'byLeaguePlayer', [s.leagueId, OPPONENT_ID]),
    );
    await removeRecord(s.deps.store, 'membership', membership[0]?.id ?? '');
    await expect(leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'membership', id: `${s.leagueId}:${OPPONENT_ID}` },
    });
  });

  it('a stored entry of a match outside the rated history is STORAGE_CORRUPTED', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    const ghost = 'ffffffff-ffff-7000-8000-000000000009' as MatchId;
    const id = ratingEntryId(ghost, ACTOR_ID);
    const fields = { before: 1500, after: 1500, delta: 0, k: 40, createdAt: 0, updatedAt: 0 };
    await insert(s.deps.store, 'ratingEntry', {
      id,
      leagueId: s.leagueId,
      matchId: ghost,
      playerId: ACTOR_ID,
      ...fields,
    });
    await expect(leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'ratingEntry', id },
    });
  });

  it('a stored standing without entries is STORAGE_CORRUPTED', async () => {
    const s = await leagueWithTwo();
    const matchId = (await recordJ3(s)) as MatchId;
    await refresh(s);
    await removeRecord(s.deps.store, 'ratingEntry', ratingEntryId(matchId, OPPONENT_ID));
    await expect(leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId })).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'ratingStanding', id: ratingStandingId(s.leagueId, OPPONENT_ID) },
    });
  });
});
