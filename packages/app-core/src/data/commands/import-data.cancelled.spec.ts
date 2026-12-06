import { describe, expect, it } from 'vitest';
import { cancelTournament } from '../../tournaments/commands/cancel-tournament.command.js';
import { withdrawEntry } from '../../tournaments/commands/withdraw-entry.command.js';
import { exportOf, FIELD } from '../../testing/data-fixtures.js';
import { KNOCKOUT_PLAN } from '../../testing/tournament-fixtures.js';
import {
  drawnTournament,
  fixtureOf,
  recordOk,
  startOk,
  viewOf,
  won,
} from '../../testing/tournament-play.js';
import { setup } from '../../testing/use-case-setup.js';
import { importData } from './import-data.command.js';

describe('data.import of a cancelled tournament (gate-tests 4c, TR-10, TR-11)', () => {
  it('keeps its withdrawn entry, its voided match and its view through export → import', async () => {
    const { s, tournamentId } = await drawnTournament(KNOCKOUT_PLAN, FIELD);
    await recordOk(s, tournamentId, 'ko-r1-m1', won('A'));
    const live = await startOk(s, tournamentId, 'ko-r1-m2');
    const out = FIELD[3] as string;
    const withdrawn = await withdrawEntry(s.deps)(s.ctx, { tournamentId, playerId: out });
    if (!withdrawn.ok) throw new Error(withdrawn.error.code);
    const cancelled = await cancelTournament(s.deps)(s.ctx, { tournamentId });
    if (!cancelled.ok) throw new Error(cancelled.error.code);
    const original = await viewOf(s, tournamentId);
    expect(original.status).toBe('cancelled');
    expect(original.entries.find((e) => e.playerId === out)?.withdrawn).toBe(true);
    expect(fixtureOf(original, 'ko-r1-m2').matchId).toBe(live);
    const file = await exportOf(s);
    expect(file.records.match.find((m) => m['id'] === live)?.['status']).toBe('voided');

    const device = setup();
    const r = await importData(device.deps)(device.ctx, { file, confirmed: true });
    expect(r.ok).toBe(true);
    const imported = await viewOf({ ...s, deps: device.deps }, tournamentId);
    expect({ ...imported, version: undefined }).toEqual({ ...original, version: undefined });
    expect(imported.entries.find((e) => e.playerId === out)?.withdrawn).toBe(true);
    const stored = await device.deps.store.read((tx) => tx.get('match', live));
    expect(stored?.status).toBe('voided');
  });
});
