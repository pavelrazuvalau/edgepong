import { DEFAULT_ELO_PARAMS } from '@edgepong/domain/rating';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ACTOR_ID, seedPlayer, setup } from '../../testing/use-case-setup.js';
import { createLeague } from './create-league.command.js';
import { updateLeagueSettings } from './update-league-settings.command.js';

const withLeague = async () => {
  const s = setup();
  await seedPlayer(s.deps, 1, ACTOR_ID);
  const r = await createLeague(s.deps)(s.ctx, { name: 'Office' });
  if (!r.ok) throw new Error('setup failed');
  return { ...s, leagueId: r.value.value.id };
};

const bo = (gamesToWin: 1 | 2 | 3 | 4) =>
  ({
    gamesToWin,
    pointsPerGame: 11,
    winBy: 2,
    servesPerTurn: 2,
    deuceServesPerTurn: 1,
    swapEndsInDecider: true,
  }) as const;

describe('updateLeagueSettings', () => {
  it('renames without touching params and without an event', async () => {
    const s = await withLeague();
    s.clock.advance(10);
    const result = await updateLeagueSettings(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      name: ' New ',
    });
    expect(result).toMatchObject({
      ok: true,
      value: { value: { name: 'New', eloParams: DEFAULT_ELO_PARAMS, myRole: 'owner' }, events: [] },
    });
    const stored = await s.deps.store.read((tx) => tx.get('league', s.leagueId));
    expect(stored).toMatchObject({ name: 'New', version: 2, updatedAt: s.clock.now() });
  });

  it('changing only the default rules emits no rating event', async () => {
    const s = await withLeague();
    const defaultRules = bo(2);
    const result = await updateLeagueSettings(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      defaultRules,
    });
    expect(result).toMatchObject({ ok: true, value: { value: { defaultRules }, events: [] } });
  });

  it('a different Elo params value emits LeagueRatingParamsChanged', async () => {
    const s = await withLeague();
    const eloParams = { ...DEFAULT_ELO_PARAMS, k: 32 };
    const result = await updateLeagueSettings(s.deps)(s.ctx, { leagueId: s.leagueId, eloParams });
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: { eloParams },
        events: [{ type: 'LeagueRatingParamsChanged', leagueId: s.leagueId }],
      },
    });
    const stored = await s.deps.store.read((tx) => tx.get('league', s.leagueId));
    expect(stored?.rating.params).toEqual(eloParams);
  });

  it('the same Elo params value emits no event', async () => {
    const s = await withLeague();
    const result = await updateLeagueSettings(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      eloParams: { ...DEFAULT_ELO_PARAMS },
    });
    expect(result).toMatchObject({ ok: true, value: { events: [] } });
  });

  it('rejects an unknown league', async () => {
    const s = await withLeague();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await updateLeagueSettings(s.deps)(s.ctx, { leagueId, name: 'X' })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });

  it('rejects invalid rules and invalid params, writing nothing', async () => {
    const s = await withLeague();
    const rules = { ...bo(3), pointsPerGame: 15 } as never;
    expect(
      await updateLeagueSettings(s.deps)(s.ctx, { leagueId: s.leagueId, defaultRules: rules }),
    ).toEqual({ ok: false, error: appError('RULES_INVALID', { field: 'pointsPerGame' }) });
    const eloParams = { ...DEFAULT_ELO_PARAMS, initialRating: 5 };
    expect(await updateLeagueSettings(s.deps)(s.ctx, { leagueId: s.leagueId, eloParams })).toEqual({
      ok: false,
      error: appError('RATING_PARAMS_INVALID', { field: 'initialRating' }),
    });
    expect(await s.deps.store.read((tx) => tx.get('league', s.leagueId))).toMatchObject({
      version: 1,
    });
  });

  it('reports myRole null when the actor is not a member', async () => {
    const s = await withLeague();
    const other = await seedPlayer(s.deps, 2);
    const result = await updateLeagueSettings(s.deps)(
      { actor: other },
      { leagueId: s.leagueId, name: 'By outsider' },
    );
    expect(result).toMatchObject({ ok: true, value: { value: { myRole: null } } });
  });

  it('reports CONCURRENT_MODIFICATION when two edits read the same version', async () => {
    const s = await withLeague();
    const [a, b] = await Promise.all([
      updateLeagueSettings(s.deps)(s.ctx, { leagueId: s.leagueId, name: 'First' }),
      updateLeagueSettings(s.deps)(s.ctx, { leagueId: s.leagueId, name: 'Second' }),
    ]);
    expect(a.ok).toBe(true);
    expect(b).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'league', id: s.leagueId }],
      }),
    });
  });
});
