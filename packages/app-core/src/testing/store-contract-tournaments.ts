import { describe, expect, it } from 'vitest';
import { ChangeSet } from '../shared/change-set.js';
import type { Store } from '../shared/store.js';
import { conflictsOf, contractFixtures, expectCommitted } from './store-contract-fixtures.js';

/** The tournament kinds (spec 4b §4.1): their records, their indexes and the match link index. */
export function describeTournamentContract(makeStore: () => Promise<Store>): void {
  describeTournamentRecords(makeStore);
  describeTournamentLinks(makeStore);
}

/** Tournaments, entries and histories: stored, found by index, one entry per tournament and player. */
function describeTournamentRecords(makeStore: () => Promise<Store>): void {
  describe('tournament records', () => {
    it('stores a tournament, its entries and its history and finds them by index', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, other, ann, bob] = [f.leagueId(), f.leagueId(), f.playerId(), f.playerId()];
      const [cup, elsewhere] = [f.tournament(league, ann), f.tournament(other, ann)];
      const [annIn, bobIn] = [f.tournamentEntry(cup.id, ann, 2), f.tournamentEntry(cup.id, bob, 1)];
      const otherIn = f.tournamentEntry(elsewhere.id, ann);
      const history = f.tournamentHistory(cup.id);
      const set = ChangeSet.empty
        .put('tournament', elsewhere, null)
        .put('tournament', cup, null)
        .put('tournamentEntry', bobIn, null)
        .put('tournamentEntry', otherIn, null)
        .put('tournamentEntry', annIn, null)
        .put('tournamentHistory', history, null);
      expectCommitted(await store.commit(set));
      const found = await store.read(async (tx) => ({
        cup: await tx.get('tournament', cup.id),
        history: await tx.get('tournamentHistory', cup.id),
        byLeague: (await tx.byIndex('tournament', 'byLeague', league)).map((t) => t.id),
        entries: (await tx.byIndex('tournamentEntry', 'byTournament', cup.id)).map((e) => e.id),
        bob: await tx.byIndex('tournamentEntry', 'byTournamentPlayer', [cup.id, bob]),
      }));
      expect(found).toEqual({
        cup: { ...cup, version: 1 },
        history: { ...history, version: 1 },
        byLeague: [cup.id],
        entries: [annIn.id, bobIn.id],
        bob: [{ ...bobIn, version: 1 }],
      });
    });

    it('allows one entry per tournament and player', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, ann] = [f.leagueId(), f.playerId()];
      const [cup, other] = [f.tournament(league, ann), f.tournament(league, ann)];
      const set = ChangeSet.empty
        .put('tournamentEntry', f.tournamentEntry(cup.id, ann), null)
        .put('tournamentEntry', f.tournamentEntry(other.id, ann), null);
      expectCommitted(await store.commit(set));
      const second = f.tournamentEntry(cup.id, ann);
      const clash = ChangeSet.empty.put('tournamentEntry', second, null);
      expect(conflictsOf(await store.commit(clash))).toEqual([
        { kind: 'tournamentEntry', id: second.id },
      ]);
      expect(await store.read((tx) => tx.get('tournamentEntry', second.id))).toBeUndefined();
    });
  });
}

/** `match.byTournament`: a match linked to a fixture, never a league match (`tournament: null`). */
function describeTournamentLinks(makeStore: () => Promise<Store>): void {
  describe('tournament links of matches', () => {
    it('indexes only linked matches by tournament and fixture', async () => {
      const store = await makeStore();
      const f = contractFixtures();
      const [league, ann, bob] = [f.leagueId(), f.playerId(), f.playerId()];
      const [cup, other] = [f.tournamentId(), f.tournamentId()];
      const pair = [ann, bob] as const;
      const r1m2 = f.linkedMatch(league, pair, 1, { tournamentId: cup, fixtureId: 'ko-r1-m2' });
      const r1m1 = f.linkedMatch(league, pair, 2, { tournamentId: cup, fixtureId: 'ko-r1-m1' });
      const again = f.linkedMatch(league, pair, 3, { tournamentId: cup, fixtureId: 'ko-r1-m1' });
      const foreign = f.linkedMatch(league, pair, 4, {
        tournamentId: other,
        fixtureId: 'ko-r1-m1',
      });
      const unlinked = f.match(league, pair, 5);
      let set = ChangeSet.empty;
      for (const m of [unlinked, again, foreign, r1m2, r1m1]) set = set.put('match', m, null);
      expectCommitted(await store.commit(set));
      const ids = await store.read(async (tx) => ({
        cup: (await tx.byIndex('match', 'byTournament', cup)).map((m) => m.id),
        fixture: (await tx.byIndex('match', 'byTournament', [cup, 'ko-r1-m1'])).map((m) => m.id),
        unlinked: (await tx.get('match', unlinked.id))?.tournament,
      }));
      expect(ids).toEqual({
        cup: [r1m1.id, again.id, r1m2.id],
        fixture: [r1m1.id, again.id],
        unlinked: null,
      });
    });
  });
}
