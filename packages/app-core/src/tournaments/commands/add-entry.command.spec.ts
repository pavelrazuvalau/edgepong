import { describe, expect, it } from 'vitest';
import { removeMember } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { commitsTogether, leagueWithTwo, OPPONENT_ID } from '../../testing/match-fixtures.js';
import { draftWith, drawDirectly } from '../../testing/tournament-fixtures.js';
import { ACTOR_ID, seedPlayer } from '../../testing/use-case-setup.js';
import { addEntry } from './add-entry.command.js';

const entriesOf = (s: Awaited<ReturnType<typeof leagueWithTwo>>, tournamentId: string) =>
  s.deps.store.read((tx) => tx.byIndex('tournamentEntry', 'byTournament', tournamentId));

describe('addEntry', () => {
  it('enters an active member: an unseeded entry, the tournament version bumped', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    s.clock.advance(5);
    const result = await addEntry(s.deps)(s.ctx, { tournamentId, playerId: OPPONENT_ID });
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: {
          id: tournamentId,
          version: '2.0',
          entries: [{ playerId: OPPONENT_ID, seed: null, withdrawn: false }],
        },
        events: [],
      },
    });
    expect(await entriesOf(s, tournamentId)).toEqual([
      expect.objectContaining({
        playerId: OPPONENT_ID,
        seed: null,
        withdrawnAt: null,
        version: 1,
        createdAt: s.clock.now(),
      }),
    ]);
    expect(await s.deps.store.read((tx) => tx.get('tournament', tournamentId))).toMatchObject({
      version: 2,
      updatedAt: s.clock.now(),
    });
  });

  it('moves the version of the view with every entry', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const first = await addEntry(s.deps)(s.ctx, { tournamentId, playerId: ACTOR_ID });
    const second = await addEntry(s.deps)(s.ctx, { tournamentId, playerId: OPPONENT_ID });
    expect(first).toMatchObject({ ok: true, value: { value: { version: '2.0' } } });
    expect(second).toMatchObject({ ok: true, value: { value: { version: '3.0' } } });
  });

  it('rejects a player who is no member, and one removed from the league', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const outsider = await seedPlayer(s.deps, 7);
    expect(await addEntry(s.deps)(s.ctx, { tournamentId, playerId: outsider })).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: outsider }),
    });
    await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: OPPONENT_ID });
    expect(await addEntry(s.deps)(s.ctx, { tournamentId, playerId: OPPONENT_ID })).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId: OPPONENT_ID }),
    });
    expect(await entriesOf(s, tournamentId)).toEqual([]);
  });

  it('rejects a player entered twice', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, [OPPONENT_ID]);
    expect(await addEntry(s.deps)(s.ctx, { tournamentId, playerId: OPPONENT_ID })).toEqual({
      ok: false,
      error: appError('ALREADY_ENTERED', { tournamentId, playerId: OPPONENT_ID }),
    });
    expect(await entriesOf(s, tournamentId)).toHaveLength(1);
  });

  it('rejects an unknown tournament and a drawn one', async () => {
    const s = await leagueWithTwo();
    const ghost = '00000000-0009-7000-8000-000000000009';
    expect(await addEntry(s.deps)(s.ctx, { tournamentId: ghost, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_FOUND', { tournamentId: ghost }),
    });
    const tournamentId = await draftWith(s, [OPPONENT_ID]);
    await drawDirectly(s.deps, tournamentId, [OPPONENT_ID]);
    expect(await addEntry(s.deps)(s.ctx, { tournamentId, playerId: ACTOR_ID })).toEqual({
      ok: false,
      error: appError('TOURNAMENT_NOT_DRAFT', { tournamentId, status: 'drawn' }),
    });
  });

  it('loses to a concurrent removal of the membership it read', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [removed, added] = await Promise.all([
      removeMember(deps)(s.ctx, { leagueId: s.leagueId, playerId: OPPONENT_ID }),
      addEntry(deps)(s.ctx, { tournamentId, playerId: OPPONENT_ID }),
    ]);
    expect(removed.ok).toBe(true);
    expect(added).toMatchObject({
      ok: false,
      error: { code: 'CONCURRENT_MODIFICATION', details: { conflicts: [{ kind: 'membership' }] } },
    });
    expect(await entriesOf(s, tournamentId)).toEqual([]);
  });

  it('lets only one of two concurrent entries in: they conflict on the tournament', async () => {
    const s = await leagueWithTwo();
    const tournamentId = await draftWith(s, []);
    const deps = { ...s.deps, store: commitsTogether(s.deps.store, 2) };
    const [a, b] = await Promise.all([
      addEntry(deps)(s.ctx, { tournamentId, playerId: ACTOR_ID }),
      addEntry(deps)(s.ctx, { tournamentId, playerId: OPPONENT_ID }),
    ]);
    expect(a.ok).toBe(true);
    expect(b).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'tournament', id: tournamentId }],
      }),
    });
  });
});
