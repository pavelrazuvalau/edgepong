import type { ExportFile } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportOf, FIELD, populated, withRecords } from '../testing/data-fixtures.js';
import { POOL_THEN_FINAL_PLAN } from '../testing/tournament-fixtures.js';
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
          reason: 'fold-mismatch',
        }),
      );
    });

    it('refuses a live match whose stored status is not the fold of its log', () => {
      const i = indexOf('match', isLiveRunning);
      const outcome = { kind: 'walkover', winner: 'A' };
      expect(
        validateSnapshot(patched('match', i, { status: 'abandoned', outcome, endedAt: 1 })),
      ).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: row('match', i)['id'] as string,
          path: `records.match.${i}`,
          reason: 'fold-mismatch',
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
          reason: 'log-gap',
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
        invalid({
          step: 'derived',
          kind: 'match',
          id: id as string,
          path: `records.match.${i}`,
          reason: 'log-not-started',
        }),
      );
    });

    it('refuses a live match whose log the fold rejects', () => {
      const i = indexOf('match', isLiveRunning);
      const id = row('match', i)['id'];
      const start = indexOf('matchEvent', (e) => e['matchId'] === id && e['seq'] === 1);
      const pointFirst = patched('matchEvent', start, { event: { type: 'point.won', side: 'A' } });
      expect(validateSnapshot(pointFirst)).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: id as string,
          path: `records.match.${i}`,
          reason: 'MATCH_NOT_STARTED',
        }),
      );
    });

    it('refuses a drawn tournament that does not project', () => {
      const t = row('tournament', 0);
      const plan = { stages: [{ stageId: 'ko', formatId: 'no-such-format', config: {} }] };
      expect(validateSnapshot(patched('tournament', 0, { plan }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'tournament',
          id: t['id'] as string,
          path: 'records.tournament.0',
          reason: 'PLAN_INVALID',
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
          reason: 'fixture-unknown',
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
          reason: 'FIXTURE_NOT_READY',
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
        invalid({
          step: 'derived',
          kind: 'match',
          id: row('match', i)['id'] as string,
          reason: 'fixture-unknown',
        }),
      );
    });

    it('refuses a deleted linked match on a fixture its tournament does not have (CR-4)', () => {
      const i = indexOf('match', isLinked);
      const m = row('match', i);
      const link = { ...(m['tournament'] as object), fixtureId: 'ko-r9-m9' };
      expect(
        validateSnapshot(patched('match', i, { tournament: link, deletedAt: m['playedAt'] })),
      ).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: m['id'] as string,
          path: `records.match.${i}.tournament.fixtureId`,
          reason: 'fixture-unknown',
        }),
      );
    });

    it('refuses a deleted linked match of a draft tournament (CR-4)', () => {
      const draft = patched('tournament', 0, { status: 'draft', draw: null });
      const unseeded = withRecords(draft, 'tournamentEntry', (rows) =>
        rows.map((r) => ({ ...r, seed: null })),
      );
      const deleted = withRecords(unseeded, 'match', (rows) =>
        rows.map((r) => (isLinked(r) ? { ...r, deletedAt: r['playedAt'] } : r)),
      );
      const i = indexOf('match', isLinked);
      expect(validateSnapshot(deleted)).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: row('match', i)['id'] as string,
          path: `records.match.${i}.tournament.fixtureId`,
          reason: 'fixture-unknown',
        }),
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
          reason: 'fixture-occupied',
        }),
      );
    });

    it("refuses a linked match whose players are not its fixture's sides", () => {
      const i = indexOf('match', (m) => isLinked(m) && m['status'] === 'finished');
      const m = row('match', i);
      const others = FIELD.filter((p) => p !== m['a'] && p !== m['b']);
      const [a, b] = others as [PlayerId, PlayerId];
      expect(validateSnapshot(patched('match', i, { a, b, players: [a, b] }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: m['id'] as string,
          path: `records.match.${i}.tournament.fixtureId`,
          reason: 'wrong-sides',
        }),
      );
    });

    it("refuses a linked match whose sides are its fixture's sides swapped", () => {
      const i = indexOf('match', (m) => isLinked(m) && m['status'] === 'live');
      const m = row('match', i);
      const [a, b] = [m['b'], m['a']];
      expect(validateSnapshot(patched('match', i, { a, b, players: [a, b] }))).toEqual(
        invalid({
          step: 'derived',
          kind: 'match',
          id: m['id'] as string,
          path: `records.match.${i}.tournament.fixtureId`,
          reason: 'wrong-sides',
        }),
      );
    });

    it("accepts a voided match whose players are no longer its fixture's sides", () => {
      const i = indexOf('match', (m) => isLinked(m) && m['status'] === 'finished');
      const m = row('match', i);
      const [a, b] = FIELD.filter((p) => p !== m['a'] && p !== m['b']) as [PlayerId, PlayerId];
      const voided = { ...m, id: UNKNOWN_ID, status: 'voided', a, b, players: [a, b] };
      expect(validateSnapshot(withRecords(file, 'match', (rows) => [...rows, voided])).ok).toBe(
        true,
      );
    });

    describe('entry seeds (ITTF audit O1)', () => {
      /** The file without its linked matches (and their events): a tournament free to change its plan. */
      const unlinked = (f: ExportFile): ExportFile => {
        const linked = new Set(
          f.records.match.filter((m) => m['tournament'] !== null).map((m) => m['id']),
        );
        const matches = withRecords(f, 'match', (rows) => rows.filter((m) => !linked.has(m['id'])));
        return withRecords(matches, 'matchEvent', (rows) =>
          rows.filter((e) => !linked.has(e['matchId'])),
        );
      };
      const seeded = (f: ExportFile, seeds: readonly (number | null)[]): ExportFile =>
        withRecords(f, 'tournamentEntry', (rows) =>
          rows.map((r, j) => ({ ...r, seed: seeds[j] ?? null })),
        );
      const entry = (j: number) => ({
        step: 'derived' as const,
        kind: 'tournamentEntry' as const,
        id: row('tournamentEntry', j)['id'] as string,
        path: `records.tournamentEntry.${j}.seed`,
        reason: 'seed-invalid' as const,
      });
      const seedOf = (j: number) => row('tournamentEntry', j)['seed'] as number;

      it('refuses a duplicate seed in a groups-first plan (it would still project)', () => {
        const pool = unlinked(patched('tournament', 0, { plan: POOL_THEN_FINAL_PLAN }));
        const twice = seeded(pool, [seedOf(0), seedOf(0), seedOf(2), seedOf(3)]);
        expect(validateSnapshot(twice)).toEqual(invalid(entry(1)));
      });

      it('refuses a drawn entry without a seed', () => {
        expect(validateSnapshot(patched('tournamentEntry', 0, { seed: null }))).toEqual(
          invalid(entry(0)),
        );
      });

      it('refuses seed 99 in a knockout plan', () => {
        expect(validateSnapshot(patched('tournamentEntry', 2, { seed: 99 }))).toEqual(
          invalid(entry(2)),
        );
      });

      it('refuses a seed in a draft', () => {
        const draft = unlinked(patched('tournament', 0, { status: 'draft', draw: null }));
        const one = seeded(draft, [null, null, 1, null]);
        expect(validateSnapshot(one)).toEqual(invalid(entry(2)));
      });

      it('accepts an unseeded draft', () => {
        const draft = unlinked(patched('tournament', 0, { status: 'draft', draw: null }));
        expect(validateSnapshot(seeded(draft, [null, null, null, null])).ok).toBe(true);
      });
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
