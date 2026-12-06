import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { contentOf, exportOf, populated, withRecords } from '../../testing/data-fixtures.js';
import { leagueWithTwo, recordJ3 } from '../../testing/match-fixtures.js';
import { setup } from '../../testing/use-case-setup.js';
import { EXPORTED_KINDS } from '../exported-kinds.js';
import { inspectImport } from './inspect-import.query.js';

const countsOf = (records: Readonly<Record<string, readonly unknown[]>>) =>
  Object.fromEntries(EXPORTED_KINDS.map((k) => [k, records[k]?.length ?? 0]));

describe('data.inspectImport (LM-5, spec 4b §6.2)', () => {
  it('reports the counts of the file and of the device and the file\'s "me", writing nothing', async () => {
    const source = await populated();
    const file = await exportOf(source);
    const device = await leagueWithTwo();
    await recordJ3(device);
    const before = await contentOf(device.deps.store);
    const r = await inspectImport(device.deps)(device.ctx, { file });
    const me = file.records.localProfile[0]?.['playerId'];
    expect(r).toEqual({
      ok: true,
      value: {
        file: { exportedAt: file.exportedAt, counts: countsOf(file.records) },
        device: { counts: countsOf(before) },
        me,
      },
    });
    expect(typeof me).toBe('string');
    expect(await contentOf(device.deps.store)).toEqual(before);
  });

  it('reports no "me" for a file without a profile', async () => {
    const file = withRecords(await exportOf(await populated()), 'localProfile', () => []);
    const s = setup();
    const r = await inspectImport(s.deps)(s.ctx, { file });
    expect(r.ok && r.value.me).toBe(null);
  });

  it('refuses a file of a newer formatVersion', async () => {
    const file = { ...(await exportOf(await populated())), formatVersion: 2 };
    const s = setup();
    expect(await inspectImport(s.deps)(s.ctx, { file })).toEqual({
      ok: false,
      error: appError('IMPORT_VERSION_UNSUPPORTED', { formatVersion: 2, supported: 1 }),
    });
  });

  it('refuses a file with a broken reference, naming it', async () => {
    const file = await exportOf(await populated());
    const event = file.records.matchEvent[0];
    const broken = withRecords(file, 'matchEvent', (rows) =>
      rows.map((e, i) => (i === 0 ? { ...e, matchId: '00000000-9999-7000-8000-000000000001' } : e)),
    );
    const s = setup();
    expect(await inspectImport(s.deps)(s.ctx, { file: broken })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', {
        step: 'reference',
        kind: 'matchEvent',
        id: event?.['id'] as string,
        path: 'records.matchEvent.0.matchId',
      }),
    });
  });

  it('refuses an input without a file, and a file that is not an export', async () => {
    const s = setup();
    const r = await inspectImport(s.deps)(s.ctx, {});
    expect(r.ok ? null : r.error.code).toBe('VALIDATION_FAILED');
    expect(await inspectImport(s.deps)(s.ctx, { file: 'notes' })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: '' }),
    });
  });
});
