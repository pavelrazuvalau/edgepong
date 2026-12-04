import { describe, expect, it } from 'vitest';
import { createPlayer } from '../commands/create-player.command.js';
import { setUpProfile } from '../commands/set-up-profile.command.js';
import { ann, setup } from '../../testing/players-fixture.js';
import { listPlayers } from './list-players.query.js';

describe('listPlayers', () => {
  it('is empty on a fresh device', async () => {
    const s = setup();
    expect(await listPlayers(s.deps)(s.ctx, {})).toEqual({ ok: true, value: [] });
  });

  it('lists every player and marks only the profile player as me', async () => {
    const s = setup();
    const me = await setUpProfile(s.deps)(s.ctx, ann);
    await createPlayer(s.deps)(s.ctx, { ...ann, displayName: 'Bob' });
    const result = await listPlayers(s.deps)(s.ctx, {});
    if (!result.ok || !me.ok) throw new Error('setup failed');
    expect(result.value.map((p) => [p.displayName, p.isMe])).toEqual([
      ['Ann', true],
      ['Bob', false],
    ]);
  });

  it('marks nobody as me without a profile', async () => {
    const s = setup();
    await createPlayer(s.deps)(s.ctx, ann);
    const result = await listPlayers(s.deps)(s.ctx, {});
    expect(result).toMatchObject({ ok: true, value: [{ isMe: false }] });
  });

  it('takes an empty object as input and rejects anything else (EmptyInput)', async () => {
    const s = setup();
    for (const input of [{ x: 1 }, undefined]) {
      expect(await listPlayers(s.deps)(s.ctx, input)).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    }
  });
});
