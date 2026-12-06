import { ExportFile } from '@edgepong/contracts';
import { describe, expect, it } from 'vitest';
import { contentOf, exportOf, populated } from '../../testing/data-fixtures.js';
import { setup } from '../../testing/use-case-setup.js';
import { EXPORTED_KINDS } from '../exported-kinds.js';
import { CURRENT_FORMAT_VERSION } from '../file-migrations.js';
import { exportData } from './export-data.query.js';

describe('data.export (LM-5, spec 4b §6.1, §6.2)', () => {
  it('exports every level-0 record exactly as stored, and no derived kind', async () => {
    const s = await populated();
    const content = await contentOf(s.deps.store);
    for (const kind of [
      'leagueHistory',
      'tournamentHistory',
      'ratingEntry',
      'ratingStanding',
      'ratingState',
    ]) {
      expect(content[kind]?.length, kind).toBeGreaterThan(0);
    }
    s.clock.advance(1000);
    const file = await exportOf(s);
    expect(ExportFile.safeParse(file).success).toBe(true);
    expect(file).toEqual({
      format: 'edgepong-export',
      formatVersion: CURRENT_FORMAT_VERSION,
      exportedAt: s.clock.now(),
      records: Object.fromEntries(EXPORTED_KINDS.map((kind) => [kind, content[kind]])),
    });
    for (const kind of EXPORTED_KINDS) expect(file.records[kind].length, kind).toBeGreaterThan(0);
  });

  it('exports an empty store as empty lists', async () => {
    const s = setup();
    const r = await exportData(s.deps)(s.ctx, {});
    expect(r.ok && Object.values(r.value.records).every((rows) => rows.length === 0)).toBe(true);
  });

  it('logs data.exported with counts per kind only, never names', async () => {
    const s = await populated();
    const file = await exportOf(s);
    const lines = s.logger.lines.filter((l) => l.event === 'data.exported');
    expect(lines).toEqual([
      {
        level: 'info',
        event: 'data.exported',
        fields: Object.fromEntries(EXPORTED_KINDS.map((k) => [k, file.records[k].length])),
      },
    ]);
    const logged = JSON.stringify(s.logger.lines);
    for (const name of ['Player 1', 'Player 2', 'Player 3', 'Cup', 'Office']) {
      expect(logged).not.toContain(name);
    }
  });

  it('refuses an input with fields', async () => {
    const s = setup();
    const r = await exportData(s.deps)(s.ctx, { all: true });
    expect(r.ok ? null : r.error.code).toBe('VALIDATION_FAILED');
  });
});
