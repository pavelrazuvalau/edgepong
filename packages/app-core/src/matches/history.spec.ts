import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { LeagueId } from '../shared/ids.js';
import { setup } from '../testing/use-case-setup.js';
import { bumpHistory } from './history.js';

const leagueId = '00000000-0009-7000-8000-000000000001' as LeagueId;

describe('bumpHistory', () => {
  it('creates the watermark at version 1, then bumps it with the stored version expected', async () => {
    const { deps, clock } = setup();
    const bump = () =>
      deps.store.read((tx) => bumpHistory(tx, ChangeSet.empty, leagueId, clock.now()));

    const first = await bump();
    expect(first.changes).toMatchObject([
      {
        op: 'put',
        kind: 'leagueHistory',
        expectedVersion: null,
        record: { id: leagueId, version: 1 },
      },
    ]);
    await deps.store.commit(first);
    clock.advance(10);

    const second = await bump();
    expect(second.changes).toMatchObject([
      { op: 'put', kind: 'leagueHistory', expectedVersion: 1, record: { version: 2 } },
    ]);
    await deps.store.commit(second);
    expect(await deps.store.read((tx) => tx.get('leagueHistory', leagueId))).toEqual({
      id: leagueId,
      version: 2,
      createdAt: clock.now() - 10,
      updatedAt: clock.now(),
    });
  });

  it('appends to the given change set', async () => {
    const { deps, clock } = setup();
    const before = ChangeSet.empty.remove('player', 'x', 1);
    const after = await deps.store.read((tx) => bumpHistory(tx, before, leagueId, clock.now()));
    expect(after.changes.map((c) => c.kind)).toEqual(['player', 'leagueHistory']);
  });

  it('bumps once per change set: a second bump of the same league adds nothing', async () => {
    const { deps, clock } = setup();
    const twice = await deps.store.read(async (tx) =>
      bumpHistory(
        tx,
        await bumpHistory(tx, ChangeSet.empty, leagueId, clock.now()),
        leagueId,
        clock.now(),
      ),
    );
    expect(twice.changes.map((c) => c.kind)).toEqual(['leagueHistory']);
  });
});
