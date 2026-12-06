import type { ExportFile } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../../shared/change-set.js';
import type { Store } from '../../shared/store.js';
import { corruptingStore } from '../../testing/corrupting-store.js';
import { contentOf, exportOf, populated } from '../../testing/data-fixtures.js';
import { leagueWithTwo, startBo1 } from '../../testing/match-fixtures.js';
import { EXPORTED_KINDS } from '../exported-kinds.js';
import { inspectImport } from '../queries/inspect-import.query.js';
import { importData } from './import-data.command.js';

type Device = Awaited<ReturnType<typeof leagueWithTwo>>;

const countsOf = (records: Readonly<Record<string, readonly unknown[]>>) =>
  Object.fromEntries(EXPORTED_KINDS.map((k) => [k, records[k]?.length ?? 0]));

/** `device` with `store` in place of its own. */
const over = <D extends Pick<Device, 'deps' | 'ctx'>>(device: D, store: Store): D => ({
  ...device,
  deps: { ...device.deps, store },
});

/** The ids of the league and tournament of the populated source. */
const idsOf = (file: ExportFile) => ({
  leagueId: file.records.league[0]?.['id'] as string,
  tournamentId: file.records.tournament[0]?.['id'] as string,
});

const versionsOf = (store: Store, ids: ReturnType<typeof idsOf>) =>
  store.read(async (tx) => ({
    league: (await tx.get('leagueHistory', ids.leagueId))?.version,
    tournament: (await tx.get('tournamentHistory', ids.tournamentId))?.version,
  }));

describe('data.import over the device as it is (H1, CR-2)', () => {
  it('inspects and imports over a device with a corrupt match record, which the import replaces', async () => {
    const file = await exportOf(await populated());
    const device = await leagueWithTwo();
    const live = await startBo1(device);
    const deviceCounts = countsOf(await contentOf(device.deps.store));
    const corrupt = over(device, corruptingStore(device.deps.store, 'match', live));
    const inspected = await inspectImport(corrupt.deps)(corrupt.ctx, { file });
    expect(inspected.ok && inspected.value.device.counts).toEqual(deviceCounts);
    const imported = await importData(corrupt.deps)(corrupt.ctx, { file, confirmed: true });
    expect(imported.ok && imported.value.value.device.counts).toEqual(deviceCounts);
    const after = await contentOf(device.deps.store);
    for (const kind of EXPORTED_KINDS) expect(after[kind], kind).toEqual(file.records[kind]);
  });

  it('starts an unreadable history at the clock and warns data.import.history_unreadable', async () => {
    const source = await populated();
    const file = await exportOf(source);
    const ids = idsOf(file);
    const before = await versionsOf(source.deps.store, ids);
    const store = corruptingStore(source.deps.store, 'leagueHistory', ids.leagueId);
    const r = await importData(over(source, store).deps)(source.ctx, { file, confirmed: true });
    expect(r.ok).toBe(true);
    expect(await versionsOf(source.deps.store, ids)).toEqual({
      league: source.clock.now(),
      tournament: (before.tournament ?? 0) + 1,
    });
    expect(source.logger.lines.filter((l) => l.level === 'warn')).toEqual([
      {
        level: 'warn',
        event: 'data.import.history_unreadable',
        fields: { kind: 'leagueHistory', id: ids.leagueId },
      },
    ]);
  });

  it('moves a history past a commit that lands after validation, before the write (CR-2)', async () => {
    const source = await populated();
    const file = await exportOf(source);
    const ids = idsOf(file);
    const inner = source.deps.store;
    const before = await versionsOf(inner, ids);
    const history = await inner.read((tx) => tx.get('tournamentHistory', ids.tournamentId));
    if (history === undefined) throw new Error('no tournament history');
    const { version, ...fields } = history;
    // Another writer's change to the tournament lands just before the import's write.
    const racing: Store = {
      read: (fn) => inner.read(fn),
      commit: (changes) => inner.commit(changes),
      replaceAll: async (records, within) => {
        const bumped = await inner.commit(
          ChangeSet.empty.put('tournamentHistory', fields, version),
        );
        if (!bumped.ok) throw new Error('the racing commit failed');
        return inner.replaceAll(records, within);
      },
    };
    const r = await importData(over(source, racing).deps)(source.ctx, { file, confirmed: true });
    expect(r.ok).toBe(true);
    // The racing commit showed version + 1: the import's data must not show it too.
    expect(await versionsOf(inner, ids)).toEqual({
      league: (before.league ?? 0) + 1,
      tournament: (before.tournament ?? 0) + 2,
    });
  });

  it('fails as INTERNAL_ERROR over a store that breaks the contract by skipping within', async () => {
    const file = await exportOf(await populated());
    const device = await leagueWithTwo();
    const inner = device.deps.store;
    const skipping: Store = {
      read: (fn) => inner.read(fn),
      commit: (changes) => inner.commit(changes),
      replaceAll: (records) => inner.replaceAll(records),
    };
    const thrown = await importData(over(device, skipping).deps)(device.ctx, {
      file,
      confirmed: true,
    }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe('data.import: replaceAll did not run within');
    expect(device.logger.lines.at(-1)).toMatchObject({
      level: 'error',
      event: 'usecase.failed',
      fields: { useCase: 'data.import', errorCode: 'INTERNAL_ERROR' },
    });
    expect(device.logger.lines.some((l) => l.event === 'data.imported')).toBe(false);
  });
});
