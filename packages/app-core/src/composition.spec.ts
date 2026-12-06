import { ok, type MatchId } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { createAppCore, refreshingCommand } from './composition.js';
import { createLeague } from './leagues/index.js';
import { StorageError } from './shared/storage-error.js';
import type { LeagueId } from './shared/ids.js';
import type { RecordKind } from './shared/records.js';
import type { Store } from './shared/store.js';
import type { Command } from './shared/use-case.js';
import { J3_OUTCOME, leagueWithTwo, OPPONENT_ID } from './testing/match-fixtures.js';
import { KNOCKOUT_PLAN } from './testing/tournament-fixtures.js';
import { interposingStore, touchRatingState } from './testing/racing-store.js';
import { ACTOR_ID } from './testing/use-case-setup.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const j3 = (s: Setup) => ({
  leagueId: s.leagueId,
  a: ACTOR_ID,
  b: OPPONENT_ID,
  rated: true,
  outcome: J3_OUTCOME,
  confirmation: { confirmed: true },
});

/** A store whose reads no longer find any league once a commit went through: refresh fails LEAGUE_NOT_FOUND. */
function leaguesVanishAfterCommit(inner: Store): Store {
  let committed = false;
  return {
    read: (fn) =>
      inner.read((tx) =>
        fn({
          get: async <K extends RecordKind>(kind: K, id: string) =>
            committed && kind === 'league' ? undefined : tx.get(kind, id),
          all: (kind) => tx.all(kind),
          byIndex: (kind, index, key) => tx.byIndex(kind, index, key),
          count: (kind) => tx.count(kind),
        }),
      ),
    replaceAll: (records, within) => inner.replaceAll(records, within),
    commit: async (changes) => {
      const r = await inner.commit(changes);
      committed = true;
      return r;
    },
  };
}

/** A store whose reads throw `STORAGE_UNAVAILABLE` once a commit went through: the follow-up refresh fails. */
function readsFailAfterCommit(inner: Store): Store {
  let committed = false;
  return {
    read: (fn) => {
      if (committed) throw new StorageError('STORAGE_UNAVAILABLE', { reason: 'request-failed' });
      return inner.read(fn);
    },
    replaceAll: (records) => inner.replaceAll(records),
    commit: async (changes) => {
      const r = await inner.commit(changes);
      committed = true;
      return r;
    },
  };
}

const events = (s: Setup) => s.logger.lines.map((l) => `${l.level} ${l.event}`);

describe('createAppCore (spec 4a §4, §5.3)', () => {
  it('a recorded result returns the command value and refreshes the rating at once', async () => {
    const s = await leagueWithTwo();
    const core = createAppCore(s.deps);

    const recorded = await core.matches.recordResult(s.ctx, j3(s));
    expect(recorded).toMatchObject({
      ok: true,
      value: { leagueId: s.leagueId, status: 'finished' },
    });
    expect(recorded.ok && 'events' in recorded.value).toBe(false);

    expect(await core.rating.verify(s.ctx, { leagueId: s.leagueId })).toEqual({
      ok: true,
      value: { leagueId: s.leagueId, ok: true, fresh: true, mismatches: [] },
    });
    expect(await core.rating.leaderboard(s.ctx, { leagueId: s.leagueId })).toMatchObject({
      ok: true,
      value: { fresh: true, rows: [{ rating: 1520 }, { rating: 1480 }] },
    });
    expect(events(s).slice(-6)).toEqual([
      'info match.finished',
      'debug usecase.completed',
      'info rating.refreshed',
      'debug usecase.completed',
      'debug usecase.completed',
      'debug usecase.completed',
    ]);
  });

  it('a command without events and a rejected command do not refresh', async () => {
    const s = await leagueWithTwo();
    const core = createAppCore(s.deps);
    const lines = s.logger.lines.length;

    expect(
      await core.players.create(s.ctx, { displayName: 'Cid', color: '#112233', initials: 'C' }),
    ).toMatchObject({ ok: true, value: { displayName: 'Cid' } });
    expect(await core.matches.recordResult(s.ctx, { ...j3(s), b: ACTOR_ID })).toMatchObject({
      ok: false,
      error: { code: 'SAME_PLAYER' },
    });
    expect(s.logger.lines.slice(lines).map((l) => l.fields['useCase'])).toEqual([
      'players.create',
      'matches.recordResult',
    ]);
  });

  it('refreshes each league of the events once', async () => {
    const s = await leagueWithTwo();
    const other = await createLeague(s.deps)(s.ctx, { name: 'Training' });
    if (!other.ok) throw new Error('createLeague failed');
    const second = other.value.value.id as LeagueId;
    // A command that reports events in two leagues, one of them twice.
    const event = (leagueId: LeagueId) => ({
      type: 'LeagueRatingParamsChanged' as const,
      leagueId,
    });
    const reporting: Command<string> = () => () =>
      Promise.resolve(
        ok({ value: 'done', events: [event(s.leagueId), event(second), event(s.leagueId)] }),
      );
    const lines = s.logger.lines.length;

    expect(await refreshingCommand(s.deps, reporting)(s.ctx, {})).toEqual({
      ok: true,
      value: 'done',
    });
    const refreshes = s.logger.lines
      .slice(lines)
      .filter((l) => l.fields['useCase'] === 'rating.refresh');
    expect(refreshes).toHaveLength(2);
  });

  it('a refresh that loses its race is logged as warn rating.refresh.conflict; the projection stays stale', async () => {
    const s = await leagueWithTwo();
    const racing = interposingStore(s.deps.store);
    const core = createAppCore({ ...s.deps, store: racing.store });
    expect(await core.matches.recordResult(s.ctx, { ...j3(s), playedAt: 1000 })).toMatchObject({
      ok: true,
    });
    racing.beforeNextRatingCommit((store) => touchRatingState(store, s.leagueId));
    const lines = s.logger.lines.length;

    const second = await core.matches.recordResult(s.ctx, { ...j3(s), playedAt: 2000 });
    expect(second).toMatchObject({ ok: true, value: { status: 'finished' } });
    expect(s.logger.lines.slice(lines)).toContainEqual({
      level: 'warn',
      event: 'rating.refresh.conflict',
      fields: { leagueId: s.leagueId },
    });
    expect(await core.rating.leaderboard(s.ctx, { leagueId: s.leagueId })).toMatchObject({
      ok: true,
      value: { fresh: false, rows: [{ ratedMatches: 2 }, { ratedMatches: 2 }] },
    });
  });

  it('a storage failure of the follow-up refresh still returns the committed result (logged, stale)', async () => {
    const s = await leagueWithTwo();
    const core = createAppCore({ ...s.deps, store: readsFailAfterCommit(s.deps.store) });
    const lines = s.logger.lines.length;

    const recorded = await core.matches.recordResult(s.ctx, j3(s));

    expect(recorded).toMatchObject({ ok: true, value: { status: 'finished' } });
    const matchId = recorded.ok ? recorded.value.id : '';
    expect(await s.deps.store.read((tx) => tx.get('match', matchId))).toMatchObject({
      id: matchId,
    });
    expect(s.logger.lines.slice(lines)).toContainEqual({
      level: 'error',
      event: 'usecase.failed',
      fields: expect.objectContaining({
        useCase: 'rating.refresh',
        errorCode: 'STORAGE_UNAVAILABLE',
      }) as unknown,
    });
    expect(
      await createAppCore(s.deps).rating.verify(s.ctx, { leagueId: s.leagueId }),
    ).toMatchObject({ ok: true, value: { fresh: false } });
  });

  it('a non-storage throw of the follow-up refresh still returns the committed result (logged, stale)', async () => {
    const s = await leagueWithTwo();
    let committed = false;
    const store: Store = {
      read: (fn) => {
        if (committed) throw new TypeError('boom');
        return s.deps.store.read(fn);
      },
      replaceAll: (records) => s.deps.store.replaceAll(records),
      commit: async (changes) => {
        const r = await s.deps.store.commit(changes);
        committed = true;
        return r;
      },
    };
    const core = createAppCore({ ...s.deps, store });
    const lines = s.logger.lines.length;

    const recorded = await core.matches.recordResult(s.ctx, j3(s));

    expect(recorded).toMatchObject({ ok: true, value: { status: 'finished' } });
    expect(s.logger.lines.slice(lines)).toContainEqual({
      level: 'error',
      event: 'usecase.failed',
      fields: expect.objectContaining({
        useCase: 'rating.refresh',
        errorCode: 'INTERNAL_ERROR',
        errorName: 'TypeError',
      }) as unknown,
    });
    expect(
      await createAppCore(s.deps).rating.verify(s.ctx, { leagueId: s.leagueId }),
    ).toMatchObject({ ok: true, value: { fresh: false } });
  });

  it('a refresh error value other than a lost race is logged as error rating.refresh.failed; the result stands', async () => {
    const s = await leagueWithTwo();
    const core = createAppCore({ ...s.deps, store: leaguesVanishAfterCommit(s.deps.store) });
    const lines = s.logger.lines.length;

    const recorded = await core.matches.recordResult(s.ctx, j3(s));

    expect(recorded).toMatchObject({ ok: true, value: { status: 'finished' } });
    expect(s.logger.lines.slice(lines)).toContainEqual({
      level: 'error',
      event: 'rating.refresh.failed',
      fields: { leagueId: s.leagueId, errorCode: 'LEAGUE_NOT_FOUND' },
    });
  });

  it('a failure of one league refresh does not stop the next league from refreshing', async () => {
    const s = await leagueWithTwo();
    let reads = 0;
    let committed = false;
    const store: Store = {
      read: (fn) => {
        // The first read after the commit is the first league's refresh: it fails, the second runs.
        if (committed && (reads += 1) === 1) throw new TypeError('boom');
        return s.deps.store.read(fn);
      },
      replaceAll: (records) => s.deps.store.replaceAll(records),
      commit: async (changes) => {
        const r = await s.deps.store.commit(changes);
        committed = true;
        return r;
      },
    };
    const other = await createLeague(s.deps)(s.ctx, { name: 'Other' });
    if (!other.ok) throw new Error('createLeague failed');
    const otherId = other.value.value.id as LeagueId;
    const twoLeagues: Command<string> = () => () =>
      Promise.resolve(
        ok({
          value: 'done',
          events: [
            { type: 'LeagueRatingParamsChanged', leagueId: s.leagueId },
            { type: 'LeagueRatingParamsChanged', leagueId: otherId },
          ],
        }),
      );
    committed = true;
    const lines = s.logger.lines.length;

    const r = await refreshingCommand({ ...s.deps, store }, twoLeagues)(s.ctx, {});

    expect(r).toEqual(ok('done'));
    const refreshes = s.logger.lines
      .slice(lines)
      .filter((l) => l.fields['useCase'] === 'rating.refresh')
      .map((l) => l.event);
    expect(refreshes).toEqual(['usecase.failed', 'usecase.completed']);
  });

  it('queries and every member of the facade run their use case', async () => {
    const s = await leagueWithTwo();
    const core = createAppCore(s.deps);
    const recorded = await core.matches.recordResult(s.ctx, j3(s));
    const matchId = (recorded.ok ? recorded.value.id : '') as MatchId;
    const leagueId = s.leagueId;

    expect(await core.profile.get(s.ctx, {})).toEqual({ ok: true, value: null });
    expect(await core.players.list(s.ctx, {})).toMatchObject({ ok: true });
    expect(await core.leagues.list(s.ctx, {})).toMatchObject({
      ok: true,
      value: [{ id: leagueId }],
    });
    expect(await core.leagues.members(s.ctx, { leagueId })).toMatchObject({ ok: true });
    expect(await core.matches.get(s.ctx, { matchId })).toMatchObject({ ok: true });
    expect(await core.matches.list(s.ctx, { leagueId })).toMatchObject({ ok: true });
    expect(await core.matches.verify(s.ctx, { leagueId })).toMatchObject({ ok: true });
    expect(await core.rating.playerHistory(s.ctx, { leagueId, playerId: ACTOR_ID })).toMatchObject({
      ok: true,
      value: { fresh: true },
    });
    expect(await core.rating.refresh(s.ctx, { leagueId })).toEqual({
      ok: true,
      value: { refreshed: false },
    });
  });

  it('the tournament and data members run their use cases (spec 4b §5.2, §6.2)', async () => {
    const s = await leagueWithTwo();
    const core = createAppCore(s.deps);
    const leagueId = s.leagueId;
    const draft = { leagueId, name: 'Cup', rated: true, plan: KNOCKOUT_PLAN };
    const created = await core.tournaments.create(s.ctx, draft);
    const tournamentId = created.ok ? created.value.id : '';
    const entry = (playerId: string) => ({ tournamentId, playerId });
    const byId = { tournamentId };

    expect(
      await core.tournaments.update(s.ctx, { tournamentId, name: 'Spring Cup' }),
    ).toMatchObject({ ok: true, value: { name: 'Spring Cup' } });
    expect(await core.tournaments.addEntry(s.ctx, entry(OPPONENT_ID))).toMatchObject({ ok: true });
    expect(await core.tournaments.removeEntry(s.ctx, entry(OPPONENT_ID))).toMatchObject({
      ok: true,
      value: { entries: [] },
    });
    expect(await core.tournaments.delete(s.ctx, byId)).toEqual({ ok: true, value: undefined });
    expect(await core.tournaments.list(s.ctx, { leagueId })).toEqual({ ok: true, value: [] });

    const again = await core.tournaments.create(s.ctx, draft);
    const id = again.ok ? again.value.id : '';
    for (const playerId of [ACTOR_ID, OPPONENT_ID]) {
      expect(await core.tournaments.addEntry(s.ctx, { tournamentId: id, playerId })).toMatchObject({
        ok: true,
      });
    }
    const draw = { tournamentId: id, method: 'random' };
    expect(await core.tournaments.draw(s.ctx, draw)).toMatchObject({ ok: true });
    expect(await core.tournaments.undoDraw(s.ctx, { tournamentId: id })).toMatchObject({
      ok: true,
      value: { status: 'draft' },
    });
    expect(await core.tournaments.draw(s.ctx, draw)).toMatchObject({ ok: true });
    const fixture = { tournamentId: id, fixtureId: 'ko-r1-m1' };
    const live = { ...fixture, firstServer: 'A', leftSide: 'A' };
    expect(await core.tournaments.startMatch(s.ctx, live)).toMatchObject({ ok: true });
    expect(await core.tournaments.voidMatch(s.ctx, fixture)).toMatchObject({
      ok: true,
      value: { status: 'voided' },
    });
    expect(await core.tournaments.cancel(s.ctx, { tournamentId: id })).toMatchObject({
      ok: true,
      value: { status: 'cancelled' },
    });

    const file = await core.data.export(s.ctx, {});
    expect(file).toMatchObject({ ok: true, value: { format: 'edgepong-export' } });
    const input = { file: file.ok ? file.value : null };
    expect(await core.data.inspectImport(s.ctx, input)).toMatchObject({ ok: true });
    expect(await core.data.import(s.ctx, { ...input, confirmed: true })).toMatchObject({
      ok: true,
    });
  });
});
