import { describe, expect, it } from 'vitest';
import { addMember, createLeague } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import {
  BO1,
  leagueWithTwo,
  OPPONENT_ID,
  recordJ3,
  startBo1,
} from '../../testing/match-fixtures.js';
import { commitVoid, seedLinkedMatch } from '../../testing/linked-matches.js';
import { ACTOR_ID, seedPlayer } from '../../testing/use-case-setup.js';
import { deleteMatch } from '../commands/delete-match.command.js';
import { listMatches } from './list-matches.query.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const list = async (s: Setup, filters: object = {}) => {
  const r = await listMatches(s.deps)(s.ctx, { leagueId: s.leagueId, ...filters });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};
const listOf = async (s: Setup, input: object) => {
  const r = await listMatches(s.deps)(s.ctx, input);
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};
const ids = (page: { matches: readonly { id: string }[] }) => page.matches.map((m) => m.id);

describe('listMatches (MT-5)', () => {
  it("lists J3's result as recorded", async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const page = await list(s);
    expect(page.next).toBeNull();
    expect(page.matches).toEqual([
      expect.objectContaining({
        id: matchId,
        mode: 'after-the-fact',
        outcome: {
          kind: 'played',
          winner: 'A',
          games: [
            [11, 7],
            [9, 11],
            [11, 5],
            [11, 8],
          ],
        },
      }),
    ]);
  });

  it('shows a tournament match with its link and a voided one with its status (MT-5, spec 4b §5.2)', async () => {
    const s = await leagueWithTwo();
    const league = await recordJ3(s, { playedAt: 10 });
    const seed = (fixtureId: string, playedAt: number) =>
      seedLinkedMatch(s.deps, {
        leagueId: s.leagueId,
        a: ACTOR_ID,
        b: OPPONENT_ID,
        rules: BO1,
        rated: true,
        link: { tournamentId: '00000000-0009-7000-8000-00000000000a', fixtureId },
        now: playedAt,
        outcome: { kind: 'played', winner: 'A', games: [[11, 3]] },
      });
    const linked = await seed('g-1', 30);
    const voided = await seed('g-2', 20);
    await commitVoid(s.deps, voided.id, s.clock.now());
    const page = await list(s);
    expect(page.matches.map((m) => [m.id, m.status, m.tournament])).toEqual([
      [linked.id, 'finished', linked.tournament],
      [voided.id, 'voided', voided.tournament],
      [league, 'finished', null],
    ]);
  });

  it('orders by playedAt desc, then id desc; excludes deleted matches and other leagues', async () => {
    const s = await leagueWithTwo();
    const old = await recordJ3(s, { playedAt: 100 });
    const recent = await recordJ3(s, { playedAt: 300 });
    const tieFirst = await recordJ3(s, { playedAt: 200 });
    const tieSecond = await recordJ3(s, { playedAt: 200 });
    const gone = await recordJ3(s, { playedAt: 250 });
    await deleteMatch(s.deps)(s.ctx, { matchId: gone });
    const other = await createLeague(s.deps)(s.ctx, { name: 'Club' });
    if (!other.ok) throw new Error('createLeague');
    const otherId = other.value.value.id;
    await addMember(s.deps)(s.ctx, { leagueId: otherId, playerId: OPPONENT_ID });
    await recordJ3(s, { leagueId: otherId, playedAt: 150 });
    expect(ids(await list(s))).toEqual([recent, tieSecond, tieFirst, old]);
  });

  it('pages with the before cursor, stable across equal playedAt', async () => {
    const s = await leagueWithTwo();
    const tied = [];
    for (let i = 0; i < 5; i++) tied.push(await recordJ3(s, { playedAt: 500 }));
    const newestFirst = [...tied].reverse();
    const first = await list(s, { limit: 2 });
    expect(ids(first)).toEqual(newestFirst.slice(0, 2));
    expect(first.next).toBe(newestFirst[1]);
    const second = await list(s, { limit: 2, before: first.next });
    expect(ids(second)).toEqual(newestFirst.slice(2, 4));
    const third = await list(s, { limit: 2, before: second.next });
    expect(ids(third)).toEqual(newestFirst.slice(4));
    expect(third.next).toBeNull();
  });

  it('keeps its place when the cursor match is deleted between pages', async () => {
    const s = await leagueWithTwo();
    const [m1, m2, m3] = [
      await recordJ3(s, { playedAt: 1 }),
      await recordJ3(s, { playedAt: 2 }),
      await recordJ3(s, { playedAt: 3 }),
    ];
    const first = await list(s, { limit: 2 });
    expect(ids(first)).toEqual([m3, m2]);
    await deleteMatch(s.deps)(s.ctx, { matchId: m2 });
    expect(ids(await list(s, { before: first.next }))).toEqual([m1]);
  });

  it('filters by player (either side)', async () => {
    const s = await leagueWithTwo();
    const third = await seedPlayer(s.deps, 3);
    await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: third });
    const withOpponent = await recordJ3(s);
    const withThird = await recordJ3(s, { a: third, b: ACTOR_ID });
    expect(ids(await list(s, { playerId: third }))).toEqual([withThird]);
    expect(ids(await list(s, { playerId: OPPONENT_ID }))).toEqual([withOpponent]);
    expect(ids(await list(s, { playerId: ACTOR_ID }))).toEqual([withThird, withOpponent]);
  });

  it('filters by rated', async () => {
    const s = await leagueWithTwo();
    const rated = await recordJ3(s);
    const friendly = await recordJ3(s, { rated: false });
    expect(ids(await list(s, { rated: true }))).toEqual([rated]);
    expect(ids(await list(s, { rated: false }))).toEqual([friendly]);
  });

  it('filters by period, both bounds inclusive', async () => {
    const s = await leagueWithTwo();
    const [at10, at20, at30, at40] = [
      await recordJ3(s, { playedAt: 10 }),
      await recordJ3(s, { playedAt: 20 }),
      await recordJ3(s, { playedAt: 30 }),
      await recordJ3(s, { playedAt: 40 }),
    ];
    expect(ids(await list(s, { from: 20, to: 30 }))).toEqual([at30, at20]);
    expect(ids(await list(s, { from: 30 }))).toEqual([at40, at30]);
    expect(ids(await list(s, { to: 10 }))).toEqual([at10]);
  });

  it('shows a live match with its folded state', async () => {
    const s = await leagueWithTwo();
    await startBo1(s);
    const [live] = (await list(s)).matches;
    expect(live).toMatchObject({ status: 'live', state: { status: 'in-progress' } });
  });

  it('rejects an unknown league', async () => {
    const s = await leagueWithTwo();
    const leagueId = '00000000-0009-7000-8000-000000000009';
    expect(await listMatches(s.deps)(s.ctx, { leagueId })).toEqual({
      ok: false,
      error: appError('LEAGUE_NOT_FOUND', { leagueId }),
    });
  });

  it('rejects a cursor that is not a match of the league', async () => {
    const s = await leagueWithTwo();
    const before = '00000000-0009-7000-8000-000000000009';
    expect(await listMatches(s.deps)(s.ctx, { leagueId: s.leagueId, before })).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FOUND', { matchId: before }),
    });
  });

  it('pages a filtered list with the cursor: the filter applies on every page', async () => {
    const s = await leagueWithTwo();
    const rated = [];
    for (let i = 1; i <= 5; i++) {
      rated.push(await recordJ3(s, { playedAt: i * 10 }));
      await recordJ3(s, { playedAt: i * 10 + 1, rated: false });
    }
    const newestFirst = [...rated].reverse();
    const first = await list(s, { rated: true, limit: 2 });
    expect(ids(first)).toEqual(newestFirst.slice(0, 2));
    const second = await list(s, { rated: true, limit: 2, before: first.next });
    expect(ids(second)).toEqual(newestFirst.slice(2, 4));
    const third = await list(s, { rated: true, limit: 2, before: second.next });
    expect(ids(third)).toEqual(newestFirst.slice(4));
    expect(third.next).toBeNull();
  });
});

describe('listMatches by player across leagues (MT-5, R19)', () => {
  /** The actor plays the opponent in the setup league and a third player in a second league. */
  const twoLeagues = async () => {
    const s = await leagueWithTwo();
    const third = await seedPlayer(s.deps, 3);
    const other = await createLeague(s.deps)(s.ctx, { name: 'Club' });
    if (!other.ok) throw new Error('createLeague');
    const clubId = other.value.value.id;
    await addMember(s.deps)(s.ctx, { leagueId: clubId, playerId: third });
    await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId: third });
    return { s, third, clubId };
  };

  it("lists a player's matches in every league, newest first, deleted ones excluded", async () => {
    const { s, third, clubId } = await twoLeagues();
    const office = await recordJ3(s, { playedAt: 100 });
    const club = await recordJ3(s, { leagueId: clubId, a: third, b: ACTOR_ID, playedAt: 200 });
    const gone = await recordJ3(s, { leagueId: clubId, a: third, b: ACTOR_ID, playedAt: 300 });
    await deleteMatch(s.deps)(s.ctx, { matchId: gone });
    const notMine = await recordJ3(s, { a: third, b: OPPONENT_ID, playedAt: 400 });

    expect(ids(await listOf(s, { playerId: ACTOR_ID }))).toEqual([club, office]);
    expect(ids(await listOf(s, { playerId: third }))).toEqual([notMine, club]);
    expect(ids(await listOf(s, { playerId: third, leagueId: clubId }))).toEqual([club]);
  });

  it('pages with the cursor and keeps the filters on every page', async () => {
    const { s, third, clubId } = await twoLeagues();
    const rated = [];
    for (let i = 1; i <= 3; i++) {
      rated.push(await recordJ3(s, { playedAt: i * 10 }));
      rated.push(
        await recordJ3(s, { leagueId: clubId, a: third, b: ACTOR_ID, playedAt: i * 10 + 5 }),
      );
      await recordJ3(s, {
        leagueId: clubId,
        a: third,
        b: ACTOR_ID,
        playedAt: i * 10 + 7,
        rated: false,
      });
    }
    const newestFirst = [...rated].reverse();
    const input = { playerId: ACTOR_ID, rated: true, limit: 4 };
    const first = await listOf(s, input);
    expect(ids(first)).toEqual(newestFirst.slice(0, 4));
    expect(first.next).toBe(newestFirst[3]);
    const second = await listOf(s, { ...input, before: first.next });
    expect(ids(second)).toEqual(newestFirst.slice(4));
    expect(second.next).toBeNull();
  });

  it("rejects a cursor that is not one of the player's matches", async () => {
    const { s, third } = await twoLeagues();
    const notMine = await recordJ3(s, { a: third, b: OPPONENT_ID });
    expect(await listMatches(s.deps)(s.ctx, { playerId: ACTOR_ID, before: notMine })).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FOUND', { matchId: notMine }),
    });
  });

  it('rejects an unknown player', async () => {
    const s = await leagueWithTwo();
    const playerId = '00000000-0009-7000-8000-000000000009';
    expect(await listMatches(s.deps)(s.ctx, { playerId })).toEqual({
      ok: false,
      error: appError('PLAYER_NOT_FOUND', { playerId }),
    });
  });

  it('needs a league or a player', async () => {
    const s = await leagueWithTwo();
    expect(await listMatches(s.deps)(s.ctx, { rated: true })).toEqual({
      ok: false,
      error: appError('VALIDATION_FAILED', { issues: [{ path: 'leagueId', issue: 'custom' }] }),
    });
  });
});
