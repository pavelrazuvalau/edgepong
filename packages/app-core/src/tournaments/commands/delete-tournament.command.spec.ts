import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { leagueWithTwo, OPPONENT_ID } from '../../testing/match-fixtures.js';
import { draftWith, drawDirectly } from '../../testing/tournament-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { getTournament } from '../queries/get-tournament.query.js';
import { deleteTournament } from './delete-tournament.command.js';

describe('deleteTournament', () => {
  it('deletes a draft with its entries: get then finds nothing', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    expect(await deleteTournament(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: true,
      value: { value: undefined, events: [] },
    });
    expect(await getTournament(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId }),
    });
    expect(await s.deps.store.read((tx) => tx.all('tournamentEntry'))).toEqual([]);
  });

  it('rejects an unknown tournament', async () => {
    const s = await leagueWithTwo();
    const tournamentId = '00000000-0009-7000-8000-000000000009';
    expect(await deleteTournament(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId }),
    });
  });

  it('rejects a drawn tournament and keeps it', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [ACTOR_ID, OPPONENT_ID]);
    await drawDirectly(s.deps, tournamentId, [ACTOR_ID, OPPONENT_ID]);
    expect(await deleteTournament(s.deps)(s.ctx, { tournamentId })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status: 'drawn' }),
    });
    expect((await getTournament(s.deps)(s.ctx, { tournamentId })).ok).toBe(true);
  });
});
