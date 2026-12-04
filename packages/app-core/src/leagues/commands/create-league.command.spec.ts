import { DEFAULT_ELO_PARAMS } from '@edgepong/domain/rating';
import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ACTOR_ID, seedPlayer, setup } from '../../testing/use-case-setup.js';
import { createLeague } from './create-league.command.js';

const bo = (gamesToWin: 1 | 2 | 3 | 4) =>
  ({
    gamesToWin,
    pointsPerGame: 11,
    winBy: 2,
    servesPerTurn: 2,
    deuceServesPerTurn: 1,
    swapEndsInDecider: true,
  }) as const;

const ittfBo5 = bo(3);

describe('createLeague', () => {
  it('creates a league with default rules and Elo params and makes the actor its owner', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const result = await createLeague(s.deps)(s.ctx, { name: ' Office ' });
    if (!result.ok) throw new Error('expected ok');
    const view = result.value.value;
    expect(view).toEqual({
      id: view.id,
      name: 'Office',
      defaultRules: ittfBo5,
      eloParams: DEFAULT_ELO_PARAMS,
      myRole: 'owner',
    });
    expect(result.value.events).toEqual([]);
    const league = await s.deps.store.read((tx) => tx.get('league', view.id));
    expect(league).toMatchObject({
      name: 'Office',
      version: 1,
      rating: { calculator: 'elo', params: DEFAULT_ELO_PARAMS },
      archivedAt: null,
    });
    const members = await s.deps.store.read((tx) => tx.byIndex('membership', 'byLeague', view.id));
    expect(members).toMatchObject([
      { leagueId: view.id, playerId: ACTOR_ID, role: 'owner', removedAt: null, version: 1 },
    ]);
  });

  it('stores the given rules and params', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const defaultRules = bo(2);
    const eloParams = { initialRating: 1000, provisionalK: 30, provisionalMatches: 5, k: 10 };
    const result = await createLeague(s.deps)(s.ctx, { name: 'L', defaultRules, eloParams });
    expect(result).toMatchObject({ ok: true, value: { value: { defaultRules, eloParams } } });
  });

  it('logs league.created with the id only, never the name', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const result = await createLeague(s.deps)(s.ctx, { name: 'Secret club' });
    if (!result.ok) throw new Error('expected ok');
    const line = s.logger.lines.find((l) => l.event === 'league.created');
    expect(line?.fields).toEqual({ leagueId: result.value.value.id });
    expect(JSON.stringify(s.logger.lines)).not.toContain('Secret club');
  });

  it('rejects invalid rules with the first bad field', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const defaultRules = { ...ittfBo5, gamesToWin: 9 } as never;
    expect(await createLeague(s.deps)(s.ctx, { name: 'L', defaultRules })).toEqual({
      ok: false,
      error: appError('RULES_INVALID', { field: 'gamesToWin' }),
    });
  });

  it('rejects invalid Elo params with the first bad field', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const eloParams = { ...DEFAULT_ELO_PARAMS, k: 0 };
    expect(await createLeague(s.deps)(s.ctx, { name: 'L', eloParams })).toEqual({
      ok: false,
      error: appError('RATING_PARAMS_INVALID', { field: 'k' }),
    });
  });

  it('rejects an unknown actor and writes nothing', async () => {
    const s = setup();
    expect(await createLeague(s.deps)(s.ctx, { name: 'L' })).toEqual({
      ok: false,
      error: appError('PLAYER_NOT_FOUND', { playerId: ACTOR_ID }),
    });
    expect(await s.deps.store.read((tx) => tx.all('league'))).toEqual([]);
    expect(s.logger.lines.some((l) => l.event === 'league.created')).toBe(false);
  });

  it('rejects an empty name as VALIDATION_FAILED', async () => {
    const s = setup();
    expect(await createLeague(s.deps)(s.ctx, { name: ' ' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
  });
});
