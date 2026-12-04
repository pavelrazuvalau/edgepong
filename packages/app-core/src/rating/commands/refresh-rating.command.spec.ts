import { describe, expect, it } from 'vitest';
import { updateLeagueSettings } from '../../leagues/index.js';
import { deleteMatch, ratedHistory } from '../../matches/index.js';
import { appError } from '../../shared/app-core-error.js';
import {
  commitsTogether,
  holdNextCommit,
  leagueWithTwo,
  recordJ3,
} from '../../testing/match-fixtures.js';
import { touchRatingState } from '../../testing/racing-store.js';
import { refresh, storedRating } from '../../testing/rating-fixtures.js';
import { entryFields, paramsHash, project, standingFields } from '../project.js';
import { refreshRating } from './refresh-rating.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const run = (s: Setup, input: object = {}) =>
  refreshRating(s.deps)(s.ctx, { leagueId: s.leagueId, ...input });

/** The projection a full recompute gives now, as read from the store. */
const expected = (s: Setup) =>
  s.deps.store.read(async (tx) => {
    const league = await tx.get('league', s.leagueId);
    if (league === undefined) throw new Error('no league');
    return project(league, await ratedHistory.load(tx, s.leagueId));
  });

describe('rating.refresh (RT-2)', () => {
  it('writes entries, standings and the watermark of a stale league and logs rating.refreshed', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s, { playedAt: 1000 });
    await recordJ3(s, { playedAt: 2000 });
    const lines = s.logger.lines.length;
    s.clock.advance(5);

    expect(await run(s)).toEqual({ ok: true, value: { value: { refreshed: true }, events: [] } });

    const want = await expected(s);
    const { entries, standings, state } = await storedRating(s);
    expect(entries.map(entryFields)).toEqual(
      [...want.entries].sort((x, y) => (x.id < y.id ? -1 : 1)),
    );
    expect(standings.map(standingFields)).toEqual(want.standings);
    expect(state).toMatchObject({
      ...want.state,
      appliedHistoryVersion: 2,
      version: 1,
      createdAt: s.clock.now(),
      updatedAt: s.clock.now(),
    });
    expect(s.logger.lines.slice(lines)).toEqual([
      {
        level: 'info',
        event: 'rating.refreshed',
        fields: { leagueId: s.leagueId, matches: 2, full: false },
      },
      expect.objectContaining({ level: 'debug', event: 'usecase.completed' }),
    ]);
  });

  it('a second refresh finds the league current: refreshed false, nothing written or logged', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    expect(await run(s)).toMatchObject({ ok: true, value: { value: { refreshed: true } } });
    const lines = s.logger.lines.length;

    expect(await run(s)).toEqual({ ok: true, value: { value: { refreshed: false }, events: [] } });
    expect((await storedRating(s)).state).toMatchObject({ version: 1 });
    expect(s.logger.lines.slice(lines).map((l) => l.event)).toEqual(['usecase.completed']);
  });

  it('full: true rebuilds a current league', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    const lines = s.logger.lines.length;

    expect(await run(s, { full: true })).toMatchObject({
      ok: true,
      value: { value: { refreshed: true } },
    });
    expect((await storedRating(s)).state).toMatchObject({ version: 2, appliedHistoryVersion: 1 });
    expect(s.logger.lines[lines]).toMatchObject({
      event: 'rating.refreshed',
      fields: { matches: 1, full: true },
    });
  });

  it('a league without history is current; full: true still writes an empty projection', async () => {
    const s = await leagueWithTwo();
    expect(await run(s)).toMatchObject({ ok: true, value: { value: { refreshed: false } } });
    expect(await storedRating(s)).toEqual({ entries: [], standings: [], state: undefined });

    expect(await run(s, { full: true })).toMatchObject({
      ok: true,
      value: { value: { refreshed: true } },
    });
    expect(await storedRating(s)).toMatchObject({
      entries: [],
      standings: [],
      state: { appliedHistoryVersion: 0, version: 1 },
    });
  });

  it('replaces the whole projection: a deleted match leaves no entries behind', async () => {
    const s = await leagueWithTwo();
    const gone = await recordJ3(s, { playedAt: 1000 });
    const kept = await recordJ3(s, { playedAt: 2000 });
    await refresh(s);
    await deleteMatch(s.deps)(s.ctx, { matchId: gone });

    expect(await run(s)).toMatchObject({ ok: true, value: { value: { refreshed: true } } });
    const { entries, standings, state } = await storedRating(s);
    expect(entries.map((e) => e.matchId)).toEqual([kept, kept]);
    expect(standings.map((x) => x.ratedMatches)).toEqual([1, 1]);
    expect(state).toMatchObject({ version: 2, appliedHistoryVersion: 3 });
  });

  it('a params change makes a current league stale; the new hash is stored', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    await refresh(s);
    const eloParams = { initialRating: 1500, provisionalK: 30, provisionalMatches: 10, k: 20 };
    await updateLeagueSettings(s.deps)(s.ctx, { leagueId: s.leagueId, eloParams });

    expect(await run(s)).toMatchObject({ ok: true, value: { value: { refreshed: true } } });
    const { standings, state } = await storedRating(s);
    expect(state?.calculatorParamsHash).toBe(paramsHash({ calculator: 'elo', params: eloParams }));
    expect(standings.map((x) => x.rating)).toEqual([1515, 1485]);
  });

  it('of two refreshes from one snapshot, the second is CONCURRENT_MODIFICATION', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s);
    const store = commitsTogether(s.deps.store, 2);
    const deps = { ...s.deps, store };
    const input = { leagueId: s.leagueId };

    const [first, second] = await Promise.all([
      refreshRating(deps)(s.ctx, input),
      refreshRating(deps)(s.ctx, input),
    ]);
    expect(first).toMatchObject({ ok: true, value: { value: { refreshed: true } } });
    expect(second).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'ratingState', id: s.leagueId }],
      }),
    });
    expect((await storedRating(s)).state).toMatchObject({ version: 1 });
  });

  it('a refresh that loses its race to another ratingState write keeps the old entries and standings', async () => {
    const s = await leagueWithTwo();
    await recordJ3(s, { playedAt: 1000 });
    await refresh(s);
    const before = await storedRating(s);
    expect(before.entries).toHaveLength(2);
    await recordJ3(s, { playedAt: 2000 });
    const held = holdNextCommit(s.deps.store);
    const lost = refreshRating({ ...s.deps, store: held.store })(s.ctx, { leagueId: s.leagueId });
    await held.committing;
    expect(await touchRatingState(s.deps.store, s.leagueId)).toBe(true);
    held.release();

    expect(await lost).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'ratingState', id: s.leagueId }],
      }),
    });
    const after = await storedRating(s);
    expect(after.entries).toEqual(before.entries);
    expect(after.standings).toEqual(before.standings);
  });

  it('rejects an unknown league and a malformed input', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await refreshRating(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
    expect(await refreshRating(s.deps)(s.ctx, { leagueId, full: 1 })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED', details: { issues: [{ path: 'full' }] } },
    });
  });
});
