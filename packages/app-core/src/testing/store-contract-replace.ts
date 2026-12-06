import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import { RECORD_KINDS, type AnyRecord, type RecordKind } from '../shared/records.js';
import { StorageError } from '../shared/storage-error.js';
import type { Store } from '../shared/store.js';
import { contractFixtures, expectCommitted } from './store-contract-fixtures.js';

type Fixtures = ReturnType<typeof contractFixtures>;
type Records = Partial<Record<RecordKind, readonly AnyRecord[]>>;

/** `draft` as `replaceAll` takes it: a full record with the version it is to keep. */
const at = <R extends object>(draft: R, version: number) => ({ ...draft, version });

/** Every kind of the store, each ordered by id: what `replaceAll` must leave behind. */
const everything = (store: Store) =>
  store.read(async (tx) => {
    const all: Record<string, readonly AnyRecord[]> = {};
    for (const kind of RECORD_KINDS) all[kind] = await tx.all(kind);
    return all;
  });

/** `records` as `everything` reads them: every kind present, each ordered by id. */
const asRead = (records: Records) =>
  Object.fromEntries(
    RECORD_KINDS.map((kind) => [
      kind,
      [...(records[kind] ?? [])].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)),
    ]),
  );

/** Old data in most kinds, committed through `commit`; returns what was written. */
async function seedOld(store: Store, f: Fixtures) {
  const [league, ann, bob] = [f.league(), f.player('Ann'), f.player('Bob')];
  const match = f.match(league.id, [ann.id, bob.id], 1);
  const cup = f.tournament(league.id, ann.id);
  const set = ChangeSet.empty
    .put('player', ann, null)
    .put('player', bob, null)
    .put('league', league, null)
    .put('membership', f.membership(league.id, ann.id), null)
    .put('match', match, null)
    .put('matchEvent', f.matchEvent(match.id, 1), null)
    .put('leagueHistory', { id: league.id, createdAt: 1, updatedAt: 1 }, null)
    .put('ratingStanding', f.standing(league.id, ann.id, 1510), null)
    .put('ratingEntry', f.entry(league.id, match.id, ann.id), null)
    .put('tournament', cup, null)
    .put('tournamentEntry', f.tournamentEntry(cup.id, ann.id, 1), null)
    .put('tournamentHistory', f.tournamentHistory(cup.id), null);
  expectCommitted(await store.commit(set));
  return { league, ann };
}

/** New records of every exported kind and both histories, with versions other than 1 (kept as given). */
function newData(f: Fixtures) {
  const [league, cat, dan] = [f.league(), f.player('Cat'), f.player('Dan')];
  const match = f.match(league.id, [cat.id, dan.id], 2);
  const cup = f.tournament(league.id, cat.id);
  const catRecord = at(cat, 3);
  const leagueRecord = at(league, 5);
  const records = {
    player: [catRecord, at(dan, 1)],
    localProfile: [at({ id: 'local-profile', createdAt: 1, updatedAt: 1, playerId: cat.id }, 2)],
    league: [leagueRecord],
    membership: [at(f.membership(league.id, cat.id), 1), at(f.membership(league.id, dan.id), 2)],
    match: [at(match, 4)],
    matchEvent: [at(f.matchEvent(match.id, 1), 1)],
    tournament: [at(cup, 6)],
    tournamentEntry: [at(f.tournamentEntry(cup.id, cat.id, 1), 2)],
    leagueHistory: [at({ id: league.id, createdAt: 1, updatedAt: 1 }, 9)],
    tournamentHistory: [at(f.tournamentHistory(cup.id), 8)],
  } satisfies Records;
  return { league, cat, records, catRecord, leagueRecord };
}

/**
 * `Store.replaceAll` (spec 4b §6.4): every record of every kind is deleted and the given ones written, in one
 * transaction, versions as given; a record that fails its schema or clashes on a key or unique index throws
 * `STORAGE_CORRUPTED` and changes nothing.
 */
export function describeReplaceAllContract(makeStore: () => Promise<Store>): void {
  describe('replaceAll', () => {
    it('replaces every kind with the given records, versions and fields as given', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      await seedOld(store, f);
      const { records } = newData(f);
      await store.replaceAll(records);
      expect(await everything(store)).toEqual(asRead(records));
    });

    it('serves only the new data to every later read, indexes included', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const old = await seedOld(store, f);
      const { league, cat, records } = newData(f);
      await store.replaceAll(records);
      const found = await store.read(async (tx) => ({
        oldLeague: await tx.get('league', old.league.id),
        oldMembers: await tx.byIndex('membership', 'byLeague', old.league.id),
        oldMatches: await tx.byIndex('match', 'byPlayer', old.ann.id),
        members: (await tx.byIndex('membership', 'byLeague', league.id)).length,
        catMatches: (await tx.byIndex('match', 'byPlayer', cat.id)).length,
      }));
      expect(found).toEqual({
        oldLeague: undefined,
        oldMembers: [],
        oldMatches: [],
        members: 2,
        catMatches: 1,
      });
    });

    it('empties the store when given no records', async () => {
      const store = await makeStore();
      await seedOld(store, contractFixtures());
      await store.replaceAll({});
      expect(await everything(store)).toEqual(asRead({}));
    });
  });
  describeReplaceAllOrdering(makeStore);
  describeReplaceAllFailures(makeStore);
}

/** How `replaceAll` orders against a read and a commit running at the same time. */
function describeReplaceAllOrdering(makeStore: () => Promise<Store>): void {
  describe('replaceAll: ordering', () => {
    it('lets a read that started before it finish on the old data', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      await seedOld(store, f);
      const { records } = newData(f);
      const before = store.read((tx) => tx.all('player'));
      const replacing = store.replaceAll(records);
      expect((await before).map((p) => p.displayName)).toEqual(['Ann', 'Bob']);
      await replacing;
      const after = await store.read((tx) => tx.all('player'));
      expect(after.map((p) => p.displayName)).toEqual(['Cat', 'Dan']);
    });

    it('orders a concurrent commit before (wiped) or after (kept) it, never half-way', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      await seedOld(store, f);
      const { records } = newData(f);
      const eve = f.player('Eve');
      const committing = store.commit(ChangeSet.empty.put('player', eve, null));
      const replacing = store.replaceAll(records);
      expectCommitted(await committing);
      await replacing;
      const players = await store.read((tx) => tx.all('player'));
      const names = players.map((p) => p.displayName);
      expect([
        ['Cat', 'Dan'],
        ['Cat', 'Dan', 'Eve'],
      ]).toContainEqual(names);
    });
  });
}

/** Expects `replaceAll` to throw `STORAGE_CORRUPTED` with `details` and returns nothing else. */
async function expectCorrupted(replacing: Promise<void>, details: object): Promise<void> {
  const failure = await replacing.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(failure).toBeInstanceOf(StorageError);
  expect(failure).toMatchObject({ code: 'STORAGE_CORRUPTED', details });
}

/** A failing `replaceAll` writes nothing: the old data stays exactly as it was. */
function describeReplaceAllFailures(makeStore: () => Promise<Store>): void {
  describe('replaceAll: failures', () => {
    it('rejects a unique index clash among the given records and keeps the old data', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      await seedOld(store, f);
      const old = await everything(store);
      const { league, cat, records } = newData(f);
      const second = at(f.membership(league.id, cat.id), 1);
      const clash = { ...records, membership: [...records.membership, second] };
      await expectCorrupted(store.replaceAll(clash), {
        kind: 'membership',
        id: second.id,
        reason: 'duplicate-key',
      });
      expect(await everything(store)).toEqual(old);
    });

    it('rejects an id given twice for one kind and keeps the old data', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      await seedOld(store, f);
      const old = await everything(store);
      const { records, catRecord } = newData(f);
      const kat = { ...catRecord, displayName: 'Kat' };
      const twice = { ...records, player: [...records.player, kat] };
      await expectCorrupted(store.replaceAll(twice), {
        kind: 'player',
        id: catRecord.id,
        reason: 'duplicate-key',
      });
      expect(await everything(store)).toEqual(old);
    });

    it('rejects a record that fails its schema and keeps the old data', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      await seedOld(store, f);
      const old = await everything(store);
      const { records, leagueRecord } = newData(f);
      const bad = { ...records, league: [{ ...leagueRecord, name: '' }] };
      await expectCorrupted(store.replaceAll(bad), {
        kind: 'league',
        id: leagueRecord.id,
        reason: 'invalid-record',
      });
      expect(await everything(store)).toEqual(old);
    });
  });
}
