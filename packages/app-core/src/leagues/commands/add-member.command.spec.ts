import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ACTOR_ID, seedPlayer, setup } from '../../testing/use-case-setup.js';
import { addMember } from './add-member.command.js';
import { createLeague } from './create-league.command.js';
import { removeMember } from './remove-member.command.js';

const withLeague = async () => {
  const s = setup();
  await seedPlayer(s.deps, 1, ACTOR_ID);
  const r = await createLeague(s.deps)(s.ctx, { name: 'Office' });
  if (!r.ok) throw new Error('setup failed');
  return { ...s, leagueId: r.value.value.id };
};

const membershipOf = (s: Awaited<ReturnType<typeof withLeague>>, playerId: string) =>
  s.deps.store.read(
    async (tx) => (await tx.byIndex('membership', 'byLeaguePlayer', [s.leagueId, playerId]))[0],
  );

describe('addMember', () => {
  it('adds a player with the player role', async () => {
    const s = await withLeague();
    const playerId = await seedPlayer(s.deps, 2);
    const result = await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
    expect(result).toMatchObject({
      ok: true,
      value: {
        value: {
          player: { id: playerId, displayName: 'Player 2', isMe: false },
          role: 'player',
          active: true,
        },
        events: [],
      },
    });
    expect(await membershipOf(s, playerId)).toMatchObject({
      role: 'player',
      removedAt: null,
      version: 1,
    });
  });

  it('rejects adding the same player twice', async () => {
    const s = await withLeague();
    const playerId = await seedPlayer(s.deps, 2);
    await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
    expect(await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId })).toEqual({
      ok: false,
      error: appError('ALREADY_A_MEMBER', { leagueId: s.leagueId, playerId }),
    });
  });

  it('rejects the owner who is already a member', async () => {
    const s = await withLeague();
    expect(
      await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: ACTOR_ID }),
    ).toMatchObject({ ok: false, error: { code: 'ALREADY_A_MEMBER' } });
  });

  it('reactivates a removed member: same id, removedAt null, version + 2', async () => {
    const s = await withLeague();
    const playerId = await seedPlayer(s.deps, 2);
    await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
    const first = await membershipOf(s, playerId);
    s.clock.advance(5);
    await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
    const removed = await membershipOf(s, playerId);
    expect(removed).toMatchObject({ version: 2, removedAt: s.clock.now() });
    s.clock.advance(5);
    const result = await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
    expect(result).toMatchObject({ ok: true, value: { value: { active: true, role: 'player' } } });
    const back = await membershipOf(s, playerId);
    expect(back).toMatchObject({
      id: first?.id,
      removedAt: null,
      version: 3,
      createdAt: first?.createdAt,
    });
    expect(back?.updatedAt).toBe(s.clock.now());
    expect(
      await s.deps.store.read((tx) => tx.byIndex('membership', 'byLeague', s.leagueId)),
    ).toHaveLength(2);
  });

  it('rejects an unknown league and an unknown player', async () => {
    const s = await withLeague();
    const playerId = await seedPlayer(s.deps, 2);
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await addMember(s.deps)(s.ctx, { leagueId, playerId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
    const ghost = '00000000-0008-7000-8000-000000000008';
    expect(await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: ghost })).toEqual({
      ok: false,
      error: appError('PLAYER_NOT_FOUND', { playerId: ghost }),
    });
  });

  it('reports CONCURRENT_MODIFICATION when the same player is added twice at once', async () => {
    const s = await withLeague();
    const playerId = await seedPlayer(s.deps, 2);
    const [a, b] = await Promise.all([
      addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId }),
      addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId }),
    ]);
    expect(a.ok).toBe(true);
    expect(b).toMatchObject({ ok: false, error: { code: 'CONCURRENT_MODIFICATION' } });
  });
});
