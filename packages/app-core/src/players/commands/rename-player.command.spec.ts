import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { createPlayer } from './create-player.command.js';
import { renamePlayer } from './rename-player.command.js';
import { ann, setup } from '../../testing/players-fixture.js';

const create = async (s: ReturnType<typeof setup>) => {
  const r = await createPlayer(s.deps)(s.ctx, ann);
  if (!r.ok) throw new Error('setup failed');
  return r.value.value.id;
};

describe('renamePlayer', () => {
  it('changes only the given fields and bumps version and updatedAt', async () => {
    const s = setup();
    const playerId = await create(s);
    s.clock.advance(10);
    const result = await renamePlayer(s.deps)(s.ctx, { playerId, displayName: ' Annie ' });
    expect(result).toMatchObject({
      ok: true,
      value: { value: { id: playerId, displayName: 'Annie', color: ann.color, isMe: false } },
    });
    const stored = await s.deps.store.read((tx) => tx.get('player', playerId));
    expect(stored).toMatchObject({
      displayName: 'Annie',
      initials: 'A',
      version: 2,
      updatedAt: s.clock.now(),
    });
    expect(stored?.createdAt).toBeLessThan(s.clock.now());
  });

  it('updates color and initials', async () => {
    const s = setup();
    const playerId = await create(s);
    await renamePlayer(s.deps)(s.ctx, { playerId, color: '#112233', initials: 'AB' });
    expect(await s.deps.store.read((tx) => tx.get('player', playerId))).toMatchObject({
      color: '#112233',
      initials: 'AB',
      displayName: 'Ann',
    });
  });

  it('rejects an unknown player', async () => {
    const s = setup();
    const playerId = '00000000-0009-7000-8000-000000000009';
    expect(await renamePlayer(s.deps)(s.ctx, { playerId, color: '#112233' })).toEqual({
      ok: false,
      error: appError('PLAYER_NOT_FOUND', { playerId }),
    });
  });

  it('rejects an empty rename as VALIDATION_FAILED', async () => {
    const s = setup();
    const playerId = await create(s);
    expect(await renamePlayer(s.deps)(s.ctx, { playerId })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
  });

  it('reports CONCURRENT_MODIFICATION when two renames read the same version', async () => {
    const s = setup();
    const playerId = await create(s);
    const [a, b] = await Promise.all([
      renamePlayer(s.deps)(s.ctx, { playerId, displayName: 'First' }),
      renamePlayer(s.deps)(s.ctx, { playerId, displayName: 'Second' }),
    ]);
    expect(a.ok).toBe(true);
    expect(b).toEqual({
      ok: false,
      error: appError('CONCURRENT_MODIFICATION', {
        conflicts: [{ kind: 'player', id: playerId }],
      }),
    });
    expect(await s.deps.store.read((tx) => tx.get('player', playerId))).toMatchObject({
      displayName: 'First',
      version: 2,
    });
  });
});
