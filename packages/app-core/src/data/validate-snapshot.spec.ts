import type { ExportFile } from '@edgepong/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportOf, populated, withRecords } from '../testing/data-fixtures.js';
import { editsOf, invalid, isLinked, UNKNOWN_ID } from '../testing/snapshot-edits.js';
import { EXPORTED_KINDS } from './exported-kinds.js';
import { validateSnapshot } from './validate-snapshot.js';

let file: ExportFile;
beforeAll(async () => {
  file = await exportOf(await populated());
  for (const kind of EXPORTED_KINDS) expect(file.records[kind].length).toBeGreaterThan(0);
});

const { row, patched, indexOf } = editsOf(() => file);

describe('validateSnapshot (spec 4b §6.3 steps 2–4)', () => {
  it('accepts an export and returns its records parsed', () => {
    const r = validateSnapshot(file);
    expect(r).toEqual({ ok: true, value: file.records });
  });

  describe('step 2: every record against its schema', () => {
    it('names the kind, the id and the path of the first bad record, never its value', () => {
      const p = row('player', 1);
      expect(validateSnapshot(patched('player', 1, { color: 'red' }))).toEqual(
        invalid({
          step: 'schema',
          kind: 'player',
          id: p['id'] as string,
          path: 'records.player.1.color',
        }),
      );
    });

    it('refuses a match with an outcome and no end time, and one without the field (TR-12)', () => {
      const i = indexOf('match', (m) => m['outcome'] !== null);
      const id = row('match', i)['id'] as string;
      const path = `records.match.${i}.endedAt`;
      expect(validateSnapshot(patched('match', i, { endedAt: null }))).toEqual(
        invalid({ step: 'schema', kind: 'match', id, path }),
      );
      expect(validateSnapshot(patched('match', i, { endedAt: undefined }))).toEqual(
        invalid({ step: 'schema', kind: 'match', id, path }),
      );
    });

    it('refuses a withdrawal of an entry that was never drawn (TR-10)', () => {
      const i = indexOf('tournamentEntry', () => true);
      const id = row('tournamentEntry', i)['id'] as string;
      const path = `records.tournamentEntry.${i}.withdrawnAt`;
      expect(
        validateSnapshot(patched('tournamentEntry', i, { seed: null, withdrawnAt: 5 })),
      ).toEqual(invalid({ step: 'schema', kind: 'tournamentEntry', id, path }));
    });

    it('refuses a voided match without a tournament (S11)', () => {
      const i = indexOf('match', (m) => !isLinked(m) && m['status'] === 'finished');
      const id = row('match', i)['id'] as string;
      expect(validateSnapshot(patched('match', i, { status: 'voided' }))).toEqual(
        invalid({ step: 'schema', kind: 'match', id, path: `records.match.${i}.status` }),
      );
    });

    it('leaves out an id that is not well-formed (it could be any text)', () => {
      expect(validateSnapshot(patched('league', 0, { id: 'Ann Smith' }))).toEqual(
        invalid({ step: 'schema', kind: 'league', path: 'records.league.0.id' }),
      );
    });
  });

  describe('step 3: uniqueness', () => {
    it('refuses an id twice in one kind', () => {
      const twice = withRecords(file, 'player', (rows) => [...rows, rows[0] ?? {}]);
      const n = file.records.player.length;
      expect(validateSnapshot(twice)).toEqual(
        invalid({
          step: 'unique',
          kind: 'player',
          id: row('player', 0)['id'] as string,
          path: `records.player.${n}`,
        }),
      );
    });

    it('refuses a second membership of one player in one league', () => {
      const m = row('membership', 0);
      const again = { ...m, id: UNKNOWN_ID };
      const n = file.records.membership.length;
      expect(validateSnapshot(withRecords(file, 'membership', (rows) => [...rows, again]))).toEqual(
        invalid({
          step: 'unique',
          kind: 'membership',
          id: UNKNOWN_ID,
          path: `records.membership.${n}`,
        }),
      );
    });

    it('refuses an event id twice and a seq twice in one match log', () => {
      const e = row('matchEvent', 0);
      const n = file.records.matchEvent.length;
      const sameEventId = { ...e, id: UNKNOWN_ID, seq: 999 };
      expect(
        validateSnapshot(withRecords(file, 'matchEvent', (rows) => [...rows, sameEventId])),
      ).toEqual(
        invalid({
          step: 'unique',
          kind: 'matchEvent',
          id: UNKNOWN_ID,
          path: `records.matchEvent.${n}`,
        }),
      );
      const sameSeq = { ...e, id: UNKNOWN_ID, eventId: UNKNOWN_ID };
      expect(
        validateSnapshot(withRecords(file, 'matchEvent', (rows) => [...rows, sameSeq])),
      ).toEqual(
        invalid({
          step: 'unique',
          kind: 'matchEvent',
          id: UNKNOWN_ID,
          path: `records.matchEvent.${n}`,
        }),
      );
    });

    it('refuses a second entry of one player in one tournament', () => {
      const again = { ...row('tournamentEntry', 0), id: UNKNOWN_ID };
      const n = file.records.tournamentEntry.length;
      expect(
        validateSnapshot(withRecords(file, 'tournamentEntry', (rows) => [...rows, again])),
      ).toEqual(
        invalid({
          step: 'unique',
          kind: 'tournamentEntry',
          id: UNKNOWN_ID,
          path: `records.tournamentEntry.${n}`,
        }),
      );
    });
  });

  describe('step 4: references', () => {
    const cases: readonly [kind: keyof ExportFile['records'], field: string][] = [
      ['localProfile', 'playerId'],
      ['membership', 'leagueId'],
      ['membership', 'playerId'],
      ['match', 'leagueId'],
      ['matchEvent', 'matchId'],
      ['tournament', 'leagueId'],
      ['tournamentEntry', 'tournamentId'],
      ['tournamentEntry', 'playerId'],
    ];
    it.each(cases)('refuses a %s whose %s names a missing record', (kind, field) => {
      expect(validateSnapshot(patched(kind, 0, { [field]: UNKNOWN_ID }))).toEqual(
        invalid({
          step: 'reference',
          kind,
          id: row(kind, 0)['id'] as string,
          path: `records.${kind}.0.${field}`,
        }),
      );
    });

    it('refuses a match whose player is missing or has no membership in its league', () => {
      const i = indexOf('match', (m) => m['tournament'] === null);
      const m = row('match', i);
      const b = m['b'] as string;
      expect(
        validateSnapshot(patched('match', i, { a: UNKNOWN_ID, players: [UNKNOWN_ID, b] })),
      ).toEqual(
        invalid({
          step: 'reference',
          kind: 'match',
          id: m['id'] as string,
          path: `records.match.${i}.a`,
        }),
      );
      const outsider = withRecords(file, 'membership', (rows) =>
        rows.filter((r) => r['playerId'] !== b),
      );
      expect(validateSnapshot(outsider)).toMatchObject({
        ok: false,
        error: {
          code: 'IMPORT_INVALID',
          details: {
            step: 'reference',
            kind: 'match',
            path: expect.stringMatching(/\.b$/) as unknown,
          },
        },
      });
    });

    it('keeps a removed member valid for the matches they played', () => {
      const removed = withRecords(file, 'membership', (rows) =>
        rows.map((r) => ({ ...r, removedAt: 9 })),
      );
      expect(validateSnapshot(removed).ok).toBe(true);
    });

    it("refuses a linked match whose league is not its tournament's league", () => {
      const other = { ...row('league', 0), id: UNKNOWN_ID, name: 'Other' };
      const leagues = withRecords(file, 'league', (rows) => [...rows, other]);
      const moved = withRecords(leagues, 'tournament', (rows) =>
        rows.map((t, j) => (j === 0 ? { ...t, leagueId: UNKNOWN_ID } : t)),
      );
      const i = indexOf('match', isLinked);
      expect(validateSnapshot(moved)).toEqual(
        invalid({
          step: 'reference',
          kind: 'match',
          id: row('match', i)['id'] as string,
          path: `records.match.${i}.tournament.tournamentId`,
        }),
      );
    });

    it('refuses a match linked to a missing tournament', () => {
      const i = indexOf('match', isLinked);
      const link = { tournamentId: UNKNOWN_ID, fixtureId: 'ko-r1-m1' };
      expect(validateSnapshot(patched('match', i, { tournament: link }))).toEqual(
        invalid({
          step: 'reference',
          kind: 'match',
          id: row('match', i)['id'] as string,
          path: `records.match.${i}.tournament.tournamentId`,
        }),
      );
    });
  });
});
