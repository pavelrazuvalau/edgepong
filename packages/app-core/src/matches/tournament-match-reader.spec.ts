import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import { BO1 } from '../testing/match-fixtures.js';
import { commitVoid, seedLinkedMatch, type LinkedSeed } from '../testing/linked-matches.js';
import { setup } from '../testing/use-case-setup.js';
import type { TournamentId } from '../shared/ids.js';
import { fixtureResult, occupies, tournamentMatchPort } from './tournament-match-reader.js';

const played = { kind: 'played', winner: 'A', games: [[11, 3]] } as const;
const retired = { kind: 'retired', winner: 'B', games: [[3, 5]] } as const;

describe('fixtureResult and occupies (spec 4b §4.1)', () => {
  it.each([
    ['live', { status: 'live', outcome: null }, null, true],
    ['finished', { status: 'finished', outcome: played }, played, true],
    ['abandoned with an outcome', { status: 'abandoned', outcome: retired }, retired, true],
    ['abandoned without one', { status: 'abandoned', outcome: null }, null, false],
    ['voided after it finished', { status: 'voided', outcome: played }, null, false],
    ['voided while live', { status: 'voided', outcome: null }, null, false],
  ] as const)('a %s match', (_, m, result, occupied) => {
    expect(fixtureResult(m)).toEqual(result);
    expect(occupies(m)).toBe(occupied);
  });
});

const T1 = '00000000-0009-7000-8000-00000000000a' as TournamentId;
const T2 = '00000000-0009-7000-8000-00000000000b' as TournamentId;

describe('tournamentMatchPort.linked', () => {
  it('reads every kept match of one tournament, in any status', async () => {
    const { deps, clock } = setup();
    const base = {
      leagueId: '00000000-0008-7000-8000-000000000001',
      a: '00000000-0001-7000-8000-000000000001',
      b: '00000000-0002-7000-8000-000000000001',
      rules: BO1,
      rated: true,
      now: clock.now(),
    };
    const seed = (tournamentId: string, fixtureId: string, patch: Partial<LinkedSeed> = {}) =>
      seedLinkedMatch(deps, { ...base, link: { tournamentId, fixtureId }, ...patch });
    const live = await seed(T1, 'g1');
    const finished = await seed(T1, 'g2', { outcome: played });
    const voided = await seed(T1, 'g3', { outcome: played });
    await commitVoid(deps, voided.id, clock.now());
    const deleted = await seed(T1, 'g4', { outcome: played });
    const { version, ...fields } = deleted;
    await deps.store.commit(ChangeSet.empty.put('match', { ...fields, deletedAt: 1 }, version));
    await seed(T2, 'g1', { outcome: played });

    const linked = await deps.store.read((tx) => tournamentMatchPort.linked(tx, T1));
    expect(linked.map((m) => [m.id, m.status])).toEqual([
      [live.id, 'live'],
      [finished.id, 'finished'],
      [voided.id, 'voided'],
    ]);
    // Every match ever linked, the deleted one too (what `undoDraw` counts, spec 4b §5.1).
    const ever = await deps.store.read((tx) => tournamentMatchPort.everLinked(tx, T1));
    expect(ever.map((m) => m.id)).toEqual([live.id, finished.id, voided.id, deleted.id]);
    expect(await deps.store.read((tx) => tournamentMatchPort.everLinked(tx, T2))).toHaveLength(1);
  });
});
