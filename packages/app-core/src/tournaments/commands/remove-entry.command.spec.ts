import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { leagueWithTwo, OPPONENT_ID } from '../../testing/match-fixtures.js';
import { draftWith, drawDirectly } from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { removeEntry } from './remove-entry.command.js';

const entriesOf = (s: Awaited<ReturnType<typeof leagueWithTwo>>, tournamentId: string) =>
  s.deps.store.read((tx) => tx.byIndex('tournamentEntry', 'byTournament', tournamentId));

describe('removeEntry', () => {
  it('removes the entry of a draft and bumps the tournament version', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    s.clock.advance(5);
    const result = await removeEntry(s.deps)(s.ctx, { tournamentId, playerId: ACTOR_ID });
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: { version: '4.0', entries: [{ playerId: OPPONENT_ID, seed: null }] },
        events: [],
      },
    });
    expect(await entriesOf(s, tournamentId)).toEqual([
      expect.objectContaining({ playerId: OPPONENT_ID }),
    ]);
    expect(await s.deps.store.read((tx) => tx.get('tournament', tournamentId))).toMatchObject({
      version: 4,
      updatedAt: s.clock.now(),
    });
  });

  it('rejects a player who is not entered', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [OPPONENT_ID]);
    expect(await removeEntry(s.deps)(s.ctx, { tournamentId, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('NOT_ENTERED', { tournamentId, playerId: ACTOR_ID }),
    });
    expect(await s.deps.store.read((tx) => tx.get('tournament', tournamentId))).toMatchObject({
      version: 2,
    });
  });

  it('rejects an unknown tournament and a drawn one', async () => {
    const s = await leagueWithTwo();
    const ghost = '00000000-0009-7000-8000-000000000009';
    expect(await removeEntry(s.deps)(s.ctx, { tournamentId: ghost, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: ghost }),
    });
    const tournamentId = await draftWith(s, [ACTOR_ID]);
    await drawDirectly(s.deps, tournamentId, [ACTOR_ID]);
    expect(await removeEntry(s.deps)(s.ctx, { tournamentId, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status: 'drawn' }),
    });
    expect(await entriesOf(s, tournamentId)).toHaveLength(1);
  });
});
