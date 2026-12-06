import { EXPORT_FORMAT_VERSION } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { appError } from '../shared/app-core-error.js';
import { CURRENT_FORMAT_VERSION, FILE_MIGRATIONS, migrateFile } from './file-migrations.js';

const records = {
  player: [],
  localProfile: [],
  league: [],
  membership: [],
  match: [],
  matchEvent: [],
  tournament: [],
  tournamentEntry: [],
};
const v1 = { format: 'edgepong-export', formatVersion: 1, exportedAt: 5, records };

describe('file migrations (spec 4b §6.1, §6.3 step 1)', () => {
  it('has no migration yet: version 1 is current', () => {
    expect(FILE_MIGRATIONS).toEqual([]);
    expect(CURRENT_FORMAT_VERSION).toBe(1);
  });

  it("reads and writes the contract's file version: the migrations end there", () => {
    expect(CURRENT_FORMAT_VERSION).toBe(EXPORT_FORMAT_VERSION);
    expect(1 + FILE_MIGRATIONS.length).toBe(CURRENT_FORMAT_VERSION);
  });

  it('takes a current file as it is', () => {
    expect(migrateFile(v1)).toEqual({ ok: true, value: v1 });
  });

  it('refuses a newer formatVersion than the code knows', () => {
    expect(migrateFile({ ...v1, formatVersion: 2 })).toEqual({
      ok: false,
      error: appError('IMPORT_VERSION_UNSUPPORTED', { formatVersion: 2, supported: 1 }),
    });
  });

  it('refuses what is not an export file, naming the path and never the value', () => {
    expect(migrateFile('hello')).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: '' }),
    });
    expect(migrateFile({ ...v1, format: 'other' })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: 'format' }),
    });
    expect(migrateFile({ ...v1, formatVersion: 0 })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: 'formatVersion' }),
    });
  });

  it('refuses a current file whose shape is wrong', () => {
    expect(migrateFile({ ...v1, records: { ...records, player: 'x' } })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: 'records.player' }),
    });
    expect(migrateFile({ ...v1, extra: true })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: '' }),
    });
  });

  it('upgrades an older file through each migration in order (a synthetic v0 → v1)', () => {
    const v0 = { format: 'edgepong-export', formatVersion: 0, exportedAt: 5, people: [] };
    const toV1 = (file: unknown) => {
      const { people, ...rest } = file as { readonly people: readonly object[] };
      return { ...rest, formatVersion: 1, records: { ...records, player: people } };
    };
    expect(migrateFile(v0, { first: 0, migrations: [toV1] })).toEqual({ ok: true, value: v1 });
  });

  it('refuses a file a migration upgrades into something invalid', () => {
    const v0 = { format: 'edgepong-export', formatVersion: 0, exportedAt: 5 };
    const broken = (file: unknown) => ({ ...(file as object), formatVersion: 1 });
    expect(migrateFile(v0, { first: 0, migrations: [broken] })).toEqual({
      ok: false,
      error: appError('IMPORT_INVALID', { step: 'envelope', path: 'records' }),
    });
  });
});
