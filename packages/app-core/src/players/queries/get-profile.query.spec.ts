import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../../shared/change-set.js';
import { createPlayer } from '../commands/create-player.command.js';
import { setUpProfile } from '../commands/set-up-profile.command.js';
import { ann, setup } from '../../testing/players-fixture.js';
import { getProfile } from './get-profile.query.js';

describe('getProfile', () => {
  it('is null before the profile is set up, even when players exist', async () => {
    const s = setup();
    await createPlayer(s.deps)(s.ctx, ann);
    expect(await getProfile(s.deps)(s.ctx, {})).toEqual({ ok: true, value: null });
  });

  it('returns the actor and its view after setup', async () => {
    const s = setup();
    const set = await setUpProfile(s.deps)(s.ctx, ann);
    if (!set.ok) throw new Error('setup failed');
    expect(await getProfile(s.deps)(s.ctx, {})).toEqual({ ok: true, value: set.value.value });
  });

  it('throws STORAGE_CORRUPTED when the profile points at a missing player', async () => {
    const s = setup();
    const set = await setUpProfile(s.deps)(s.ctx, ann);
    if (!set.ok) throw new Error('setup failed');
    await s.deps.store.commit(ChangeSet.empty.remove('player', set.value.value.actor, 1));
    await expect(getProfile(s.deps)(s.ctx, {})).rejects.toMatchObject({
      code: 'STORAGE_CORRUPTED',
      details: { kind: 'player', id: set.value.value.actor, reason: 'dangling-reference' },
    });
  });

  it('takes an empty object as input and rejects anything else (EmptyInput)', async () => {
    const s = setup();
    for (const input of [{ x: 1 }, undefined]) {
      expect(await getProfile(s.deps)(s.ctx, input)).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    }
  });
});
