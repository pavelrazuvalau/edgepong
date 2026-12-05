import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { TournamentId } from '../shared/ids.js';
import { setup } from '../testing/use-case-setup.js';
import { bumpTournamentHistory } from './tournament-history.js';

const tournamentId = '00000000-0009-7000-8000-000000000002' as TournamentId;

describe('bumpTournamentHistory', () => {
  it('creates the watermark at version 1, then bumps it with the stored version expected', async () => {
    const { deps, clock } = setup();
    const bump = () =>
      deps.store.read((tx) =>
        bumpTournamentHistory(tx, ChangeSet.empty, tournamentId, clock.now()),
      );

    const first = await bump();
    expect(first.changes).toMatchObject([
      {
        op: 'put',
        kind: 'tournamentHistory',
        expectedVersion: null,
        record: { id: tournamentId, version: 1 },
      },
    ]);
    await deps.store.commit(first);
    clock.advance(10);

    const second = await bump();
    expect(second.changes).toMatchObject([
      { op: 'put', kind: 'tournamentHistory', expectedVersion: 1, record: { version: 2 } },
    ]);
    await deps.store.commit(second);
    expect(await deps.store.read((tx) => tx.get('tournamentHistory', tournamentId))).toEqual({
      id: tournamentId,
      version: 2,
      createdAt: clock.now() - 10,
      updatedAt: clock.now(),
    });
  });

  it('appends to the given change set', async () => {
    const { deps, clock } = setup();
    const before = ChangeSet.empty.remove('player', 'x', 1);
    const after = await deps.store.read((tx) =>
      bumpTournamentHistory(tx, before, tournamentId, clock.now()),
    );
    expect(after.changes.map((c) => c.kind)).toEqual(['player', 'tournamentHistory']);
  });

  it('bumps once per change set: a second bump of the same tournament adds nothing', async () => {
    const { deps, clock } = setup();
    const twice = await deps.store.read(async (tx) =>
      bumpTournamentHistory(
        tx,
        await bumpTournamentHistory(tx, ChangeSet.empty, tournamentId, clock.now()),
        tournamentId,
        clock.now(),
      ),
    );
    expect(twice.changes.map((c) => c.kind)).toEqual(['tournamentHistory']);
  });
});
