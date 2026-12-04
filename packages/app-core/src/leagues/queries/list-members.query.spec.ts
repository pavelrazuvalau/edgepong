import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ACTOR_ID, seedPlayer, setup } from '../../testing/use-case-setup.js';
import { ChangeSet } from '../../shared/change-set.js';
import { StorageError } from '../../shared/storage-error.js';
import { addMember } from '../commands/add-member.command.js';
import { createLeague } from '../commands/create-league.command.js';
import { removeMember } from '../commands/remove-member.command.js';
import { listMembers } from './list-members.query.js';

describe('listMembers', () => {
  it('lists active and removed members with their player views', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const r = await createLeague(s.deps)(s.ctx, { name: 'L' });
    if (!r.ok) throw new Error('setup failed');
    const leagueId = r.value.value.id;
    const p2 = await seedPlayer(s.deps, 2);
    await addMember(s.deps)(s.ctx, { leagueId, playerId: p2 });
    await removeMember(s.deps)(s.ctx, { leagueId, playerId: p2 });
    const result = await listMembers(s.deps)(s.ctx, { leagueId });
    expect(result).toMatchObject({
      ok: true,
      value: [
        { player: { id: ACTOR_ID, isMe: false }, role: 'owner', active: true },
        { player: { id: p2 }, role: 'player', active: false },
      ],
    });
  });

  it('rejects an unknown league', async () => {
    const s = setup();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await listMembers(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });

  it('throws STORAGE_CORRUPTED on a membership whose player is missing (a dangling level-0 reference)', async () => {
    const s = setup();
    await seedPlayer(s.deps, 1, ACTOR_ID);
    const r = await createLeague(s.deps)(s.ctx, { name: 'L' });
    if (!r.ok) throw new Error('setup failed');
    const leagueId = r.value.value.id;
    const [m] = await s.deps.store.read((tx) => tx.byIndex('membership', 'byLeague', leagueId));
    if (m === undefined) throw new Error('setup failed');
    const { version, ...draft } = m;
    const ghost = '00000000-0008-7000-8000-000000000008';
    await s.deps.store.commit(
      ChangeSet.empty.put(
        'membership',
        { ...draft, id: draft.id, playerId: ghost as typeof m.playerId },
        version,
      ),
    );
    const thrown = await listMembers(s.deps)(s.ctx, { leagueId }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(StorageError);
    expect(thrown).toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: ghost, reason: 'dangling-reference' },
    });
  });
});
