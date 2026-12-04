import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { LOCAL_PROFILE_ID } from '../local-profile.record.js';
import { setUpProfile } from './set-up-profile.command.js';
import { ann, setup } from '../../testing/players-fixture.js';

describe('setUpProfile', () => {
  it('creates the player and the local profile in one commit', async () => {
    const s = setup();
    const result = await setUpProfile(s.deps)(s.ctx, ann);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { actor, player } = result.value.value;
    expect(player).toEqual({ id: actor, ...ann, isMe: true });
    const profile = await s.deps.store.read((tx) => tx.get('localProfile', LOCAL_PROFILE_ID));
    expect(profile).toEqual({
      id: LOCAL_PROFILE_ID,
      playerId: actor,
      version: 1,
      createdAt: s.clock.now(),
      updatedAt: s.clock.now(),
    });
    expect(await s.deps.store.read((tx) => tx.get('player', actor))).toMatchObject({
      accountId: null,
      displayName: 'Ann',
    });
  });

  it('refuses a second setup, naming the existing player, and writes nothing', async () => {
    const s = setup();
    const first = await setUpProfile(s.deps)(s.ctx, ann);
    if (!first.ok) throw new Error('setup failed');
    const second = await setUpProfile(s.deps)(s.ctx, { ...ann, displayName: 'Bob' });
    expect(second).toEqual({
      ok: false,
      error: appError('PROFILE_EXISTS', { playerId: first.value.value.actor }),
    });
    expect(await s.deps.store.read((tx) => tx.all('player'))).toHaveLength(1);
  });

  it('rejects invalid input', async () => {
    const s = setup();
    expect(await setUpProfile(s.deps)(s.ctx, { ...ann, displayName: '' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
  });
});
