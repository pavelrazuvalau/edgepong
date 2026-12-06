import type { ExportFile } from '@edgepong/contracts';
import { err } from '@edgepong/domain';
import { describe, expect, it } from 'vitest';
import { appendEvents } from '../../matches/commands/append-events.command.js';
import { leaderboard } from '../../rating/queries/leaderboard.query.js';
import { appError } from '../../shared/app-core-error.js';
import type { CoreDeps } from '../../shared/deps.js';
import { StorageError } from '../../shared/storage-error.js';
import type { Store } from '../../shared/store.js';
import { contentOf, exportOf, populated, withRecords } from '../../testing/data-fixtures.js';
import { batch, leagueWithTwo, points, startBo1 } from '../../testing/match-fixtures.js';
import { setup } from '../../testing/use-case-setup.js';
import { EXPORTED_KINDS } from '../exported-kinds.js';
import { importData } from './import-data.command.js';

type Setup = ReturnType<typeof setup>;

const run = (s: Pick<Setup, 'deps' | 'ctx'>, input: object) => importData(s.deps)(s.ctx, input);

const countsOf = (records: Readonly<Record<string, readonly unknown[]>>) =>
  Object.fromEntries(EXPORTED_KINDS.map((k) => [k, records[k]?.length ?? 0]));

/** The ids of the league and tournament of the populated source. */
const idsOf = (file: ExportFile) => ({
  leagueId: file.records.league[0]?.['id'] as string,
  tournamentId: file.records.tournament[0]?.['id'] as string,
});

/** The history watermarks of `leagueId` and `tournamentId` (0 when there is none). */
const historiesOf = (deps: CoreDeps, ids: ReturnType<typeof idsOf>) =>
  deps.store.read(async (tx) => ({
    league: (await tx.get('leagueHistory', ids.leagueId))?.version ?? 0,
    tournament: (await tx.get('tournamentHistory', ids.tournamentId))?.version ?? 0,
  }));

/** Imports `file` into `s`, confirmed; throws when it fails (setup only). */
async function importOk(s: Pick<Setup, 'deps' | 'ctx'>, file: ExportFile) {
  const r = await run(s, { file, confirmed: true });
  if (!r.ok) throw new Error(`importOk: ${r.error.code}`);
  return r.value;
}

describe('data.import (LM-5, spec 4b §6.2–§6.4)', () => {
  it('needs confirmed: true and writes nothing without it', async () => {
    const file = await exportOf(await populated());
    const device = await leagueWithTwo();
    const before = await contentOf(device.deps.store);
    expect(await run(device, { file })).toEqual({
      ok: false,
      error: appError('CONFIRMATION_REQUIRED'),
    });
    expect(await contentOf(device.deps.store)).toEqual(before);
  });

  it('needs confirmed: true: confirmed: false is CONFIRMATION_REQUIRED and writes nothing', async () => {
    const file = await exportOf(await populated());
    const device = await leagueWithTwo();
    const before = await contentOf(device.deps.store);
    expect(await run(device, { file, confirmed: false })).toEqual({
      ok: false,
      error: appError('CONFIRMATION_REQUIRED'),
    });
    expect(await contentOf(device.deps.store)).toEqual(before);
  });

  it('refuses an input with unknown fields', async () => {
    const s = setup();
    const r = await run(s, { file: {}, confirmed: true, merge: true });
    expect(r.ok ? null : r.error.code).toBe('VALIDATION_FAILED');
  });

  it('replaces the device data with the file and rebuilds the derived levels', async () => {
    const source = await populated();
    const file = await exportOf(source);
    const device = await leagueWithTwo('Home');
    await startBo1(device);
    const deviceCounts = countsOf(await contentOf(device.deps.store));
    const r = await run(device, { file, confirmed: true });
    expect(r).toEqual({
      ok: true,
      value: {
        value: {
          file: { exportedAt: file.exportedAt, counts: countsOf(file.records) },
          device: { counts: deviceCounts },
          me: file.records.localProfile[0]?.['playerId'],
        },
        events: [],
      },
    });
    const after = await contentOf(device.deps.store);
    for (const kind of EXPORTED_KINDS) expect(after[kind], kind).toEqual(file.records[kind]);
    const ids = idsOf(file);
    expect(await historiesOf(device.deps, ids)).toEqual({ league: 1, tournament: 1 });
    const original = await contentOf(source.deps.store);
    // The projection rebuilt from the file equals the source's, but for its stamps and versions.
    const unstamped = (rows: readonly object[] | undefined) =>
      (rows ?? []).map((r) => ({ ...r, createdAt: 0, updatedAt: 0, version: 0 }));
    for (const kind of ['ratingEntry', 'ratingStanding'] as const) {
      expect(unstamped(after[kind]), kind).toEqual(unstamped(original[kind]));
      expect(after[kind]?.length, kind).toBeGreaterThan(0);
    }
    const board = await leaderboard(device.deps)(device.ctx, { leagueId: ids.leagueId });
    expect(board.ok && board.value.fresh).toBe(true);
  });

  it('leaves no way to the live match the device was scoring: its id is MATCH_NOT_FOUND', async () => {
    const file = await exportOf(await populated());
    const device = await leagueWithTwo();
    const live = await startBo1(device);
    expect(file.records.match.some((m) => m['id'] === live)).toBe(false);
    await importOk(device, file);
    const imported = await contentOf(device.deps.store);
    const r = await appendEvents(device.deps)(device.ctx, {
      matchId: live,
      events: batch(500, points('A', 1)),
    });
    expect(r).toEqual({ ok: false, error: appError('MATCH_NOT_FOUND', { matchId: live }) });
    expect(await contentOf(device.deps.store)).toEqual(imported);
  });

  it('moves every history version forward past the device value for the same id', async () => {
    const source = await populated();
    const file = await exportOf(source);
    const ids = idsOf(file);
    const before = await historiesOf(source.deps, ids);
    expect(before.league).toBeGreaterThan(1);
    expect(before.tournament).toBeGreaterThan(1);
    await importOk(source, file);
    expect(await historiesOf(source.deps, ids)).toEqual({
      league: before.league + 1,
      tournament: before.tournament + 1,
    });
  });

  it('refuses a file with a broken reference and leaves the device unchanged', async () => {
    const file = await exportOf(await populated());
    const event = file.records.matchEvent[0];
    const broken = withRecords(file, 'matchEvent', (rows) =>
      rows.map((e, i) => (i === 0 ? { ...e, matchId: '00000000-9999-7000-8000-000000000001' } : e)),
    );
    const device = await leagueWithTwo();
    await startBo1(device);
    const before = await contentOf(device.deps.store);
    expect(await run(device, { file: broken, confirmed: true })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', {
        step: 'reference',
        kind: 'matchEvent',
        id: event?.['id'] as string,
        path: 'records.matchEvent.0.matchId',
      }),
    });
    expect(await contentOf(device.deps.store)).toEqual(before);
  });

  it('refuses a live match whose stored outcome disagrees with its fold, writing nothing', async () => {
    const file = await exportOf(await populated());
    const i = file.records.match.findIndex(
      (m) => m['mode'] === 'live' && m['status'] === 'finished',
    );
    const m = file.records.match[i];
    const wrong = withRecords(file, 'match', (rows) =>
      rows.map((r, j) =>
        j === i ? { ...r, outcome: { ...(r['outcome'] as object), winner: 'B' } } : r,
      ),
    );
    const device = setup();
    const r = await run(device, { file: wrong, confirmed: true });
    expect(r).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', {
        step: 'derived',
        kind: 'match',
        id: m?.['id'] as string,
        path: `records.match.${i}`,
        reason: 'fold-mismatch',
      }),
    });
    expect(countsOf(await contentOf(device.deps.store))).toEqual(countsOf({}));
  });

  it('refuses a newer formatVersion', async () => {
    const file = { ...(await exportOf(await populated())), formatVersion: 2 };
    const r = await run(setup(), { file, confirmed: true });
    expect(r).toEqual({
      ok: false,
      error: appError('IMPORT_VERSION_UNSUPPORTED', { formatVersion: 2, supported: 1 }),
    });
  });

  it('logs data.imported with counts only, and the use case lines', async () => {
    const file = await exportOf(await populated());
    const device = setup();
    await importOk(device, file);
    const lines = device.logger.lines;
    expect(lines.filter((l) => l.event === 'data.imported')).toEqual([
      { level: 'info', event: 'data.imported', fields: countsOf(file.records) },
    ]);
    expect(lines.at(-1)).toMatchObject({
      level: 'debug',
      event: 'usecase.completed',
      fields: { useCase: 'data.import' },
    });
    const logged = JSON.stringify(lines);
    for (const name of ['Player 1', 'Player 2', 'Player 3', 'Cup', 'Office']) {
      expect(logged).not.toContain(name);
    }
  });
});

/** `inner` whose commits after a `replaceAll` give `fail()` instead: the import's rating refresh fails. */
function refreshFails(inner: Store, fail: () => ReturnType<Store['commit']>): Store {
  let replaced = false;
  return {
    read: (fn) => inner.read(fn),
    commit: (changes) => (replaced ? fail() : inner.commit(changes)),
    replaceAll: async (records, within) => {
      await inner.replaceAll(records, within);
      replaced = true;
    },
  };
}

describe('data.import: after the write', () => {
  it('keeps the import when the rating refresh loses a race: warns, the projection stays stale', async () => {
    const file = await exportOf(await populated());
    const s = setup();
    const conflict = appError('CONCURRENT_MODIFICATION', { conflicts: [] });
    const store = refreshFails(s.deps.store, () => Promise.resolve(err(conflict)));
    const device = { ...s, deps: { ...s.deps, store } };
    const summary = await importOk(device, file);
    expect(summary.value.file.counts).toEqual(countsOf(file.records));
    const { leagueId } = idsOf(file);
    expect(s.logger.lines.filter((l) => l.event === 'data.import.refresh_failed')).toEqual([
      {
        level: 'warn',
        event: 'data.import.refresh_failed',
        fields: { leagueId, errorCode: 'CONCURRENT_MODIFICATION' },
      },
    ]);
    const board = await leaderboard(s.deps)(s.ctx, { leagueId });
    expect(board.ok && board.value.fresh).toBe(false);
    expect((await contentOf(s.deps.store))['match']).toEqual(file.records.match);
  });

  it('keeps the import when the rating refresh throws: warns with the storage code', async () => {
    const file = await exportOf(await populated());
    const s = setup();
    const failure = new StorageError('STORAGE_UNAVAILABLE', { reason: 'request-failed' });
    const store = refreshFails(s.deps.store, () => Promise.reject(failure));
    await importOk({ ...s, deps: { ...s.deps, store } }, file);
    const { leagueId } = idsOf(file);
    expect(s.logger.lines.filter((l) => l.event === 'data.import.refresh_failed')).toEqual([
      {
        level: 'warn',
        event: 'data.import.refresh_failed',
        fields: { leagueId, errorCode: 'STORAGE_UNAVAILABLE' },
      },
    ]);
    expect(s.logger.lines.some((l) => l.event === 'data.imported')).toBe(true);
  });

  it('warns with INTERNAL_ERROR when the rating refresh throws anything else', async () => {
    const file = await exportOf(await populated());
    const s = setup();
    const store = refreshFails(s.deps.store, () => Promise.reject(new TypeError('boom')));
    await importOk({ ...s, deps: { ...s.deps, store } }, file);
    expect(s.logger.lines.filter((l) => l.event === 'data.import.refresh_failed')).toEqual([
      {
        level: 'warn',
        event: 'data.import.refresh_failed',
        fields: { leagueId: idsOf(file).leagueId, errorCode: 'INTERNAL_ERROR' },
      },
    ]);
  });

  it('fails as the store does when the write fails, and the device keeps its data', async () => {
    const file = await exportOf(await populated());
    const device = await leagueWithTwo();
    const before = await contentOf(device.deps.store);
    const failure = new StorageError('STORAGE_UNAVAILABLE', { reason: 'request-failed' });
    const store: Store = {
      read: (fn) => device.deps.store.read(fn),
      commit: (changes) => device.deps.store.commit(changes),
      replaceAll: () => Promise.reject(failure),
    };
    const thrown = await run(
      { ...device, deps: { ...device.deps, store } },
      { file, confirmed: true },
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(thrown).toBe(failure);
    expect(device.logger.lines.at(-1)).toMatchObject({
      level: 'error',
      event: 'usecase.failed',
      fields: { useCase: 'data.import', errorCode: 'STORAGE_UNAVAILABLE' },
    });
    expect(device.logger.lines.some((l) => l.event === 'data.imported')).toBe(false);
    expect(await contentOf(device.deps.store)).toEqual(before);
  });
});
