import { describe, expect, it } from 'vitest';
import { createPlayer } from './create-player.command.js';
import { ann, setup } from '../../testing/players-fixture.js';

describe('createPlayer', () => {
  it('stores a trimmed player with a null account and returns its view', async () => {
    const { deps, ctx, clock } = setup();
    const result = await createPlayer(deps)(ctx, { ...ann, displayName: '  Ann ' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const view = result.value.value;
    expect(view).toEqual({ id: view.id, ...ann, isMe: false });
    expect(result.value.events).toEqual([]);
    const stored = await deps.store.read((tx) => tx.get('player', view.id));
    expect(stored).toEqual({
      id: view.id,
      ...ann,
      accountId: null,
      version: 1,
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
  });

  it.each([
    ['empty', ''],
    ['41 chars', 'x'.repeat(41)],
  ])('rejects a %s display name and writes nothing', async (_n, displayName) => {
    const { deps, ctx } = setup();
    const result = await createPlayer(deps)(ctx, { ...ann, displayName });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED', details: { issues: [{ path: 'displayName' }] } },
    });
    expect(await deps.store.read((tx) => tx.all('player'))).toEqual([]);
  });

  it('logs no player data', async () => {
    const { deps, ctx, logger } = setup();
    await createPlayer(deps)(ctx, ann);
    expect(JSON.stringify(logger.lines)).not.toContain('Ann');
  });
});

describe('createPlayer with a broken id generator', () => {
  it('throws instead of storing a malformed id', async () => {
    const { deps, ctx } = setup();
    const broken = { ...deps, ids: { next: () => 'not-an-id' } };
    await expect(createPlayer(broken)(ctx, ann)).rejects.toThrow(TypeError);
    expect(await deps.store.read((tx) => tx.all('player'))).toEqual([]);
  });
});
