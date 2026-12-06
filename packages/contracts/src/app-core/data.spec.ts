import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../errors/error-code.js';
import {
  EXPORT_FORMAT_VERSION,
  ExportEnvelope,
  ExportFile,
  ImportInput,
  ImportSummary,
} from './data.js';

const empty = {
  player: [],
  localProfile: [],
  league: [],
  membership: [],
  match: [],
  matchEvent: [],
  tournament: [],
  tournamentEntry: [],
};
const file = {
  format: 'edgepong-export',
  formatVersion: 1,
  exportedAt: 1764927000000,
  records: empty,
};

describe('ExportFile', () => {
  it('is file version EXPORT_FORMAT_VERSION, 1 so far', () => {
    expect(EXPORT_FORMAT_VERSION).toBe(1);
    expect(ExportFile.safeParse({ ...file, formatVersion: EXPORT_FORMAT_VERSION }).success).toBe(
      true,
    );
  });

  it('accepts a file with empty arrays, with or without app', () => {
    expect(ExportFile.safeParse(file).success).toBe(true);
    expect(ExportFile.safeParse({ ...file, app: {} }).success).toBe(true);
    expect(ExportFile.safeParse({ ...file, app: { storageVersion: 2 } }).success).toBe(true);
    expect(
      ExportFile.safeParse({ ...file, records: { ...empty, player: [{ id: 'x' }] } }).success,
    ).toBe(true);
  });
  it.each([
    ['an unknown record kind', { ...file, records: { ...empty, ratingEntry: [] } }],
    ['an unknown top-level key', { ...file, extra: 1 }],
    ['a missing kind', { ...file, records: { ...empty, match: undefined } }],
    ['a non-object record', { ...file, records: { ...empty, player: [1] } }],
    ['formatVersion 2', { ...file, formatVersion: 2 }],
    ['another format', { ...file, format: 'other' }],
    ['storageVersion 0', { ...file, app: { storageVersion: 0 } }],
    ['negative exportedAt', { ...file, exportedAt: -1 }],
  ])('rejects %s', (_n, value) => {
    expect(ExportFile.safeParse(value).success).toBe(false);
  });
});

describe('ExportEnvelope', () => {
  it('reads any version and keeps the rest', () => {
    const r = ExportEnvelope.parse({ format: 'edgepong-export', formatVersion: 7, more: 1 });
    expect(r.formatVersion).toBe(7);
  });
  it('rejects a foreign file or version 0', () => {
    expect(ExportEnvelope.safeParse({ format: 'x', formatVersion: 1 }).success).toBe(false);
    expect(ExportEnvelope.safeParse({ format: 'edgepong-export', formatVersion: 0 }).success).toBe(
      false,
    );
  });
});

describe('ImportInput', () => {
  it('takes any file and an optional confirmed flag (the import, not the schema, asks for true)', () => {
    expect(ImportInput.safeParse({ file: 'anything' }).success).toBe(true);
    expect(ImportInput.safeParse({ file: {}, confirmed: true }).success).toBe(true);
    expect(ImportInput.safeParse({ file: {}, confirmed: false }).success).toBe(true);
    expect(ImportInput.safeParse({ file: {}, confirmed: 'yes' }).success).toBe(false);
    expect(ImportInput.safeParse({ file: {}, extra: 1 }).success).toBe(false);
  });
});

describe('ImportSummary', () => {
  const counts = {
    player: 1,
    localProfile: 1,
    league: 0,
    membership: 0,
    match: 0,
    matchEvent: 0,
    tournament: 0,
    tournamentEntry: 0,
  };
  it('accepts counts per kind and a null me', () => {
    expect(
      ImportSummary.safeParse({ file: { exportedAt: 1, counts }, device: { counts }, me: null })
        .success,
    ).toBe(true);
    expect(
      ImportSummary.safeParse({ file: { exportedAt: 1, counts }, device: { counts }, me: 'p' })
        .success,
    ).toBe(true);
  });
  it('rejects a missing kind and a negative count', () => {
    const short = { ...counts, match: undefined };
    expect(
      ImportSummary.safeParse({
        file: { exportedAt: 1, counts: short },
        device: { counts },
        me: null,
      }).success,
    ).toBe(false);
    expect(
      ImportSummary.safeParse({
        file: { exportedAt: 1, counts },
        device: { counts: { ...counts, match: -1 } },
        me: null,
      }).success,
    ).toBe(false);
  });
});

describe('ErrorCode', () => {
  it.each([
    'TOURNAMENT_NOT_FOUND',
    'TOURNAMENT_NOT_DRAFT',
    'TOURNAMENT_NOT_DRAWN',
    'TOURNAMENT_HAS_MATCHES',
    'ALREADY_ENTERED',
    'NOT_ENTERED',
    'ALREADY_WITHDRAWN',
    'PLAN_INVALID',
    'ENTRIES_INVALID',
    'FIXTURE_NOT_READY',
    'FIXTURE_HAS_MATCH',
    'MATCH_MANAGED_BY_TOURNAMENT',
    'CORRECTION_AFFECTS_BRACKET',
    'IMPORT_INVALID',
    'IMPORT_VERSION_UNSUPPORTED',
  ])('contains %s', (code) => {
    expect(ErrorCode.options).toContain(code);
  });
});
