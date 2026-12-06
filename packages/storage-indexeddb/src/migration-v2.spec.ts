import {
  createAppCore,
  RECORD_KINDS,
  type AnyRecord,
  type Ctx,
  type MatchRecord,
  type RecordKind,
  type Store,
} from '@edgepong/app-core';
import {
  createInMemoryStore,
  describeJourneys,
  FakeClock,
  noopLogger,
  SequentialIds,
} from '@edgepong/app-core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { openIndexedDbStore, type IndexedDbStore } from './index.js';
import { MIGRATIONS } from './migrations.js';
import { openDatabase } from './open-database.js';

// Deterministic database names (06 §5: no randomness); every store is closed after its test.
let named = 0;
const nextName = () => `migration-v2-${++named}`;
const open: IndexedDbStore[] = [];
afterEach(() => {
  for (const store of open.splice(0)) store.close();
});

const V1 = MIGRATIONS.slice(0, 1);
/** The record kinds v1 has a store for: the tournament kinds came with v2. */
const V1_KINDS = RECORD_KINDS.filter((k) => !k.startsWith('tournament'));

/** Every record of every kind in `store`. */
const dump = (store: Store) =>
  store.read(async (tx) => {
    const kinds = await Promise.all(RECORD_KINDS.map(async (k) => [k, await tx.all(k)] as const));
    return Object.fromEntries(kinds) as Record<RecordKind, readonly AnyRecord[]>;
  });

/** A match as v1 code stored it: without the `tournament` link and the `endedAt` time. */
const asV1 = (kind: RecordKind, r: AnyRecord): unknown =>
  kind === 'match'
    ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'tournament' && k !== 'endedAt'))
    : r;

/** Writes `records` with the raw API into a database built by the v1 migration only. */
async function v1Database(name: string, records: Record<RecordKind, readonly AnyRecord[]>) {
  const db = await openDatabase(indexedDB, name, V1);
  expect([...db.objectStoreNames].sort()).toEqual([...V1_KINDS].sort());
  const tx = db.transaction(V1_KINDS, 'readwrite');
  for (const kind of V1_KINDS)
    for (const r of records[kind]) tx.objectStore(kind).put(asV1(kind, r));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('v1 write failed'));
  });
  db.close();
}

const BO3 = {
  gamesToWin: 2,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
} as const;

const eventId = (n: number) => `00000000-${n.toString(16).padStart(4, '0')}-7000-8000-00000000e000`;
const points = (from: number, side: 'A' | 'B', n: number) =>
  Array.from({ length: n }, (_, i) => ({
    eventId: eventId(from + i),
    event: { type: 'point.won', side },
  }));

/** One core over `store`, with the same deterministic sources each time it is built. */
function coreOver(store: Store, ids: SequentialIds) {
  return createAppCore({ store, clock: new FakeClock(), ids, logger: noopLogger });
}

/**
 * 4a data: a profile, a second player, a league, a live Bo3 one game in, and a result entered after the fact.
 */
async function seed(store: Store, ids: SequentialIds) {
  const core = coreOver(store, ids);
  const value = <T>(r: { ok: true; value: T } | { ok: false; error: { code: string } }): T => {
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  };
  const none: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as Ctx['actor'] };
  const me = { displayName: 'Ann', color: '#aa3344', initials: 'A' };
  const ctx: Ctx = { actor: value(await core.profile.setUp(none, me)).actor as Ctx['actor'] };
  const bobIn = { displayName: 'Bob', color: '#3355aa', initials: 'B' };
  const bob = value(await core.players.create(ctx, bobIn)).id;
  const leagueId = value(await core.leagues.create(ctx, { name: 'Office' })).id;
  value(await core.leagues.addMember(ctx, { leagueId, playerId: bob }));
  const pair = { leagueId, a: ctx.actor, b: bob, rules: BO3 };
  const live = { ...pair, firstServer: 'A', leftSide: 'A' } as const;
  const matchId = value(await core.matches.start(ctx, live)).id;
  value(await core.matches.appendEvents(ctx, { matchId, events: points(1, 'A', 11) }));
  const played = {
    kind: 'played',
    winner: 'B',
    games: [
      [9, 11],
      [8, 11],
    ],
  } as const;
  const after = { ...pair, outcome: played, confirmation: { confirmed: true } } as const;
  value(await core.matches.recordResult(ctx, after));
  return { ctx, leagueId, matchId, value };
}

describe('migration v1 → v2 over 4a data', () => {
  it('rewrites every match with tournament: null, same version, and leaves the rest as it was', async () => {
    const source = createInMemoryStore();
    const ids = new SequentialIds();
    const { ctx, leagueId, matchId, value } = await seed(source, ids);
    const before = await dump(source);
    expect(before.match).toHaveLength(2);
    const name = nextName();
    await v1Database(name, before);

    const store = await openIndexedDbStore({ name });
    open.push(store);
    // `before` came from the v2 code: its matches already carry `tournament: null`.
    expect(await dump(store)).toEqual(before);

    // The 4a commands go on over the upgraded data: the live match finishes, both results count.
    const core = coreOver(store, ids);
    const decider = [...points(12, 'B', 11), ...points(23, 'A', 11)];
    const end = { matchId, events: decider, confirmation: { confirmed: true } };
    const ended = value(await core.matches.appendEvents(ctx, end));
    expect(ended.view).toMatchObject({ status: 'finished', outcome: { winner: 'A' } });
    const board = value(await core.rating.leaderboard(ctx, { leagueId }));
    expect(board.rows.map((r) => r.ratedMatches)).toEqual([2, 2]);
    expect(value(await core.matches.verify(ctx, { leagueId })).ok).toBe(true);
  });
});

describe('migration v1 → v2: the end time of a match', () => {
  it('backfills endedAt: playedAt after the fact, updatedAt for a live match, null without an outcome', async () => {
    const source = createInMemoryStore();
    await seed(source, new SequentialIds());
    const before = await dump(source);
    // Last writes later than the play times, so the backfill's source shows; plus a live match that finished.
    const stored = before.match as readonly MatchRecord[];
    const after = stored.find((m) => m.mode === 'after-the-fact');
    const live = stored.find((m) => m.mode === 'live');
    if (after === undefined || live === undefined) throw new Error('seed: two matches expected');
    const finishedLive: MatchRecord = {
      ...live,
      id: '00000000-0099-7000-8000-000000000000' as MatchRecord['id'],
      status: 'finished',
      outcome: after.outcome,
      playedAt: 3000,
      updatedAt: 6000,
    };
    const records = {
      ...before,
      match: [
        ...stored.map((m) => (m === after ? { ...m, playedAt: 4000, updatedAt: 5000 } : m)),
        finishedLive,
      ],
    };
    const name = nextName();
    await v1Database(name, records);

    const store = await openIndexedDbStore({ name });
    open.push(store);
    const matches = (await dump(store)).match.map((m) =>
      'endedAt' in m ? [m.mode, m.status, m.endedAt] : [m.id, 'no endedAt'],
    );
    expect(matches.sort()).toEqual([
      ['after-the-fact', 'finished', 4000],
      ['live', 'finished', 6000],
      ['live', 'live', null],
    ]);
  });
});

describeJourneys('indexeddb upgraded from v1', async () => {
  const name = nextName();
  (await openDatabase(indexedDB, name, V1)).close();
  const store = await openIndexedDbStore({ name });
  open.push(store);
  return store;
});
