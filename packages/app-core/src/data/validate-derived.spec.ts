import type { ExportFile } from '@edgepong/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportOf, populated, withRecords } from '../testing/data-fixtures.js';
import {
  editsOf,
  invalid,
  isLinked,
  isLiveRunning,
  UNKNOWN_ID,
} from '../testing/snapshot-edits.js';
import { validateSnapshot } from './validate-snapshot.js';

let file: ExportFile;
beforeAll(async () => {
  file = await exportOf(await populated());
});

const { row, patched, indexOf } = editsOf(() => file);

describe('validateSnapshot (spec 4b §6.3 step 5)', () => {
  describe('step 5: derived consistency', () => {
    it('refuses a live match whose stored outcome is not the fold of its log', () => {
      const i = indexOf('match', (m) => m['mode'] === 'live' && m['status'] === 'finished');
      const m = row('match', i);
      const outcome = { ...(m['outcome'] as object), winner: 'B' };
      expect(validateSnapshot(patched('match', i, { outcome }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: m['id'] as string,
          path: `records.match.${i}`,
        }),
      );
    });

    it('refuses a live match whose stored status is not the fold of its log', () => {
      const i = indexOf('match', isLiveRunning);
      const outcome = { kind: 'walkover', winner: 'A' };
      expect(validateSnapshot(patched('match', i, { status: 'abandoned', outcome }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: row('match', i)['id'] as string,
          path: `records.match.${i}`,
        }),
      );
    });

    it('refuses an event log with a gap', () => {
      const i = indexOf('matchEvent', (e) => e['seq'] === 2);
      const matchId = row('matchEvent', i)['matchId'];
      const gap = withRecords(file, 'matchEvent', (rows) => rows.filter((_, j) => j !== i));
      const third = gap.records.matchEvent.findIndex(
        (e) => e['matchId'] === matchId && e['seq'] === 3,
      );
      expect(validateSnapshot(gap)).toEqual(
        invalid({
          step: 'derived',
          kind: 'matchEvent',
          id: gap.records.matchEvent[third]?.['id'] as string,
          path: `records.matchEvent.${third}.seq`,
        }),
      );
    });

    it('refuses a live match whose log does not fold (no start)', () => {
      const i = indexOf('match', isLiveRunning);
      const id = row('match', i)['id'];
      const without = withRecords(file, 'matchEvent', (rows) =>
        rows.filter((e) => e['matchId'] !== id),
      );
      expect(validateSnapshot(without)).toEqual(
        invalid({ step: 'derived', kind: 'match', id: id as string, path: `records.match.${i}` }),
      );
    });

    it('refuses a live match whose log the fold rejects', () => {
      const i = indexOf('match', isLiveRunning);
      const id = row('match', i)['id'];
      const start = indexOf('matchEvent', (e) => e['matchId'] === id && e['seq'] === 1);
      const pointFirst = patched('matchEvent', start, { event: { type: 'point.won', side: 'A' } });
      expect(validateSnapshot(pointFirst)).toEqual(
        invalid({ step: 'derived', kind: 'match', id: id as string, path: `records.match.${i}` }),
      );
    });

    it('refuses a drawn tournament that does not project', () => {
      const t = row('tournament', 0);
      const unseeded = withRecords(file, 'tournamentEntry', (rows) =>
        rows.map((r, j) => (j === 0 ? { ...r, seed: null } : r)),
      );
      expect(validateSnapshot(unseeded)).toEqual(
        invalid({
          step: 'derived',
          kind: 'tournament',
          id: t['id'] as string,
          path: 'records.tournament.0',
        }),
      );
      const plan = { stages: [{ stageId: 'ko', formatId: 'no-such-format', config: {} }] };
      expect(validateSnapshot(patched('tournament', 0, { plan }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'tournament',
          id: t['id'] as string,
          path: 'records.tournament.0',
        }),
      );
    });

    it('refuses a linked match on a fixture its tournament does not have', () => {
      const i = indexOf('match', isLinked);
      const m = row('match', i);
      const link = { ...(m['tournament'] as object), fixtureId: 'ko-r9-m9' };
      expect(validateSnapshot(patched('match', i, { tournament: link }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: m['id'] as string,
          path: `records.match.${i}.tournament.fixtureId`,
        }),
      );
    });

    it('refuses a tournament whose results do not project (a result for a fixture still waiting)', () => {
      const i = indexOf('match', (m) => isLinked(m) && m['status'] === 'finished');
      const link = { ...(row('match', i)['tournament'] as object), fixtureId: 'ko-r2-m1' };
      expect(validateSnapshot(patched('match', i, { tournament: link }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'tournament',
          id: row('tournament', 0)['id'] as string,
          path: 'records.tournament.0',
        }),
      );
    });

    it('refuses a linked match of a draft tournament (it has no fixtures)', () => {
      const draft = patched('tournament', 0, { status: 'draft', draw: null });
      const unseeded = withRecords(draft, 'tournamentEntry', (rows) =>
        rows.map((r) => ({ ...r, seed: null })),
      );
      const i = indexOf('match', isLinked);
      expect(validateSnapshot(unseeded)).toMatchObject(
        invalid({ step: 'derived', kind: 'match', id: row('match', i)['id'] as string }),
      );
    });

    it('refuses two active matches on one fixture', () => {
      const i = indexOf('match', (m) => isLinked(m) && m['status'] === 'finished');
      const m = row('match', i);
      const again = { ...m, id: UNKNOWN_ID };
      const n = file.records.match.length;
      expect(validateSnapshot(withRecords(file, 'match', (rows) => [...rows, again]))).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: UNKNOWN_ID,
          path: `records.match.${n}.tournament.fixtureId`,
        }),
      );
    });

    it('accepts a voided match next to the active one on its fixture', () => {
      const i = indexOf('match', (m) => isLinked(m) && m['status'] === 'finished');
      const voided = { ...row('match', i), id: UNKNOWN_ID, status: 'voided' };
      expect(validateSnapshot(withRecords(file, 'match', (rows) => [...rows, voided])).ok).toBe(
        true,
      );
    });
  });
});
