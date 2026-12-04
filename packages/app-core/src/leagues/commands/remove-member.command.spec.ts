import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { StorageError } from '../../shared/storage-error.js';
import { ACTOR_ID, seedPlayer, setup } from '../../testing/use-case-setup.js';
import { addMember } from './add-member.command.js';
import { createLeague } from './create-league.command.js';
import { removeMember } from './remove-member.command.js';

const withMember = async () => {
  const s = setup();
  await seedPlayer(s.deps, 1, ACTOR_ID);
  const r = await createLeague(s.deps)(s.ctx, { name: 'Office' });
  if (!r.ok) throw new Error('setup failed');
  const leagueId = r.value.value.id;
  const playerId = await seedPlayer(s.deps, 2);
  await addMember(s.deps)(s.ctx, { leagueId, playerId });
  return { ...s, leagueId, playerId };
};

describe('removeMember', () => {
  it('sets removedAt and keeps the record', async () => {
    const s = await withMember();
    s.clock.advance(7);
    const result = await removeMember(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      playerId: s.playerId,
    });
    expect(result).toMatchObject({
      ok: true,
      value: { value: { player: { id: s.playerId }, role: 'player', active: false }, events: [] },
    });
    const [m] = await s.deps.store.read((tx) =>
      tx.byIndex('membership', 'byLeaguePlayer', [s.leagueId, s.playerId]),
    );
    expect(m).toMatchObject({ removedAt: s.clock.now(), updatedAt: s.clock.now(), version: 2 });
  });

  it('rejects a player who is not a member', async () => {
    const s = await withMember();
    const playerId = await seedPlayer(s.deps, 3);
    expect(await removeMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId })).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', { leagueId: s.leagueId, playerId }),
    });
  });

  it('rejects removing a member who is already removed', async () => {
    const s = await withMember();
    const input = { leagueId: s.leagueId, playerId: s.playerId };
    await removeMember(s.deps)(s.ctx, input);
    expect(await removeMember(s.deps)(s.ctx, input)).toEqual({
      ok: false,
      error: appError('NOT_A_MEMBER', input),
    });
  });

  it('throws STORAGE_CORRUPTED when the membership names a missing player (a dangling level-0 reference)', async () => {
    const s = await withMember();
    const [m] = await s.deps.store.read((tx) =>
      tx.byIndex('membership', 'byLeaguePlayer', [s.leagueId, s.playerId]),
    );
    if (m === undefined) throw new Error('setup failed');
    const { version, ...draft } = m;
    const ghost = '00000000-0008-7000-8000-000000000008' as typeof m.playerId;
    await s.deps.store.commit(
      ChangeSet.empty.put('membership', { ...draft, playerId: ghost }, version),
    );

    const thrown = await removeMember(s.deps)(s.ctx, {
      leagueId: s.leagueId,
      playerId: ghost,
    }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(StorageError);
    expect(thrown).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: ghost, reason: 'dangling-reference' },
    });
  });
});
