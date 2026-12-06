import type { ExportFile, TournamentView } from '@edgepong/contracts';
import { expect } from 'vitest';
import type { Ctx } from '../shared/ctx.js';
import {
  BEFORE_PROFILE,
  defined,
  must,
  newLeague,
  newPlayer,
  openCore,
  setUpMe,
  unversioned,
  type Harness,
  type MakeStore,
} from './journey-harness.js';
import { recordJ3 } from './journey-results.js';
import { SequentialIds } from './sequential-ids.js';
import { disqualifyTwice, dqCup } from './journey-disqualification.js';
import { score, type Played } from './journey-tournament-play.js';
import { journeyJ4 } from './journey-tournament.js';
import { BO1 } from './match-fixtures.js';
import { allMatches } from './rating-oracle.js';

const KINDS = [
  'player',
  'localProfile',
  'league',
  'membership',
  'match',
  'matchEvent',
  'tournament',
  'tournamentEntry',
] as const;

/** Per-kind record counts of a file: all the `data.*` log lines may carry (07 §4). */
const countsOf = (file: ExportFile) =>
  Object.fromEntries(KINDS.map((k) => [k, file.records[k].length]));

/** The tournaments J9 compares: J4's and a cup with an event-disqualified entry (TR-12). */
interface Tournaments {
  readonly j4: string;
  readonly dq: string;
}

/**
 * Every query of every context over the data of `leagueId` and both tournaments, as `ctx` sees it (the view
 * versions left out, see `unversioned`).
 */
async function everything(h: Harness, ctx: Ctx, leagueId: string, ids: Tournaments) {
  const { core } = h;
  const players = must(await core.players.list(ctx, {}), 'players.list');
  const league = { leagueId };
  const ratingHistories = [];
  for (const p of players) {
    const input = { leagueId, playerId: p.id };
    ratingHistories.push(await core.rating.playerHistory(ctx, input));
  }
  const view = async (tournamentId: string): Promise<TournamentView> =>
    must(await core.tournaments.get(ctx, { tournamentId }), 'tournaments.get');
  const tournament = await view(ids.j4);
  const dqCupView = await view(ids.dq);
  const tournaments = must(await core.tournaments.list(ctx, league), 'tournaments.list');
  return {
    profile: await core.profile.get(ctx, {}),
    players,
    leagues: await core.leagues.list(ctx, {}),
    members: await core.leagues.members(ctx, league),
    matches: await allMatches(core, ctx, leagueId),
    verifyMatches: await core.matches.verify(ctx, league),
    leaderboard: await core.rating.leaderboard(ctx, league),
    ratingHistories,
    verifyRating: await core.rating.verify(ctx, league),
    tournaments: tournaments.map(unversioned),
    tournament: unversioned(tournament),
    dqCup: unversioned(dqCupView),
  };
}

const exportOf = async (h: Harness, ctx: Ctx): Promise<ExportFile> =>
  must(await h.core.data.export(ctx, {}), 'data.export');

/** The `data.*` lines of a logger carry the counts of the file and nothing else. */
function expectCountsOnly(h: Harness, event: string, file: ExportFile): void {
  const lines = h.logger.lines.filter((l) => l.event === event);
  expect(lines.map((l) => l.fields)).toEqual([countsOf(file)]);
}

/**
 * J9 tail (spec 4b §9, LM-5) after J4 (with its entry withdrawn by hand, TR-10), a cup whose fourth seed is out by
 * two disqualifications (TR-12: a derived walkover and a flagged standing, both derived on read) and a live league
 * match left mid-game: export → import into a fresh store → every query of every context equals the original; a
 * file with one broken reference → `IMPORT_INVALID` and the device unchanged; import over a device with other
 * data → only the file's data remains.
 */
export async function journeyJ9(makeStore: MakeStore): Promise<void> {
  const source = await journeyJ4(makeStore);
  const four = must(await source.h.core.players.list(source.ctx, {}), 'players.list').slice(0, 4);
  const cup = await dqCup(
    source,
    four.map((x) => x.id),
  );
  const dq = await disqualifyTwice(cup);
  const ids: Tournaments = { j4: source.tournamentId, dq: cup.tournamentId };
  const live = await liveLeagueMatch(source);
  const file = await exportOf(source.h, source.ctx);
  expectCountsOnly(source.h, 'data.exported', file);
  expect(file.records.match.some((m) => m['id'] === live)).toBe(true);
  const original = await everything(source.h, source.ctx, source.leagueId, ids);
  expect(original.tournament.complete).toBe(true);

  const fresh = await openCore(makeStore);
  const summary = must(await fresh.core.data.inspectImport(BEFORE_PROFILE, { file }), 'inspect');
  expect(summary).toEqual({
    file: { exportedAt: file.exportedAt, counts: countsOf(file) },
    device: { counts: Object.fromEntries(KINDS.map((k) => [k, 0])) },
    me: source.ctx.actor,
  });
  expect(await fresh.core.data.import(BEFORE_PROFILE, { file })).toMatchObject({
    ok: false,
    error: { code: 'CONFIRMATION_REQUIRED' },
  });
  must(await fresh.core.data.import(BEFORE_PROFILE, { file, confirmed: true }), 'data.import');
  expectCountsOnly(fresh, 'data.imported', file);
  const imported = await everything(fresh, source.ctx, source.leagueId, ids);
  expect(imported).toEqual(original);
  // TR-12 after the round trip: still derived from the imported results alone.
  const [group] = imported.dqCup.stages;
  const third = group?.fixtures.find((f) => f.id === dq.third.id);
  expect(third).toMatchObject({ status: 'done', derived: true });
  expect(group?.standings.find((s) => s.playerId === dq.out)?.disqualified).toBe(true);
  // TR-10 after the round trip: J4's bye holder, withdrawn by hand, travels as its entry's withdrawnAt and is
  // still out, its waiting semi-final a derived walkover.
  expect(file.records.tournamentEntry.filter((e) => e['withdrawnAt'] !== null)).toHaveLength(1);
  expect(imported.tournament.entries.filter((e) => e.withdrawn)).toHaveLength(1);
  const fixtures = imported.tournament.stages.flatMap((s) => s.fixtures);
  expect(fixtures.filter((f) => f.derived && f.matchId === null)).toHaveLength(1);
  expect((await exportOf(fresh, source.ctx)).records).toEqual(file.records);
  await expectStillScorable(fresh, source, live);

  await overOtherData(makeStore, source, ids, { file, original });
}

/** A live league match, Ann vs Bob, three points in: its events travel in the file. */
async function liveLeagueMatch(p: Played): Promise<string> {
  const players = must(await p.h.core.players.list(p.ctx, {}), 'players.list');
  const bob = players.find((x) => x.displayName === 'Bob');
  const input = {
    leagueId: p.leagueId,
    a: p.ctx.actor,
    b: defined(bob, 'Bob').id,
    rules: BO1,
    firstServer: 'A',
    leftSide: 'A',
  };
  const matchId = must(await p.h.core.matches.start(p.ctx, input), 'matches.start').id;
  await score(p, matchId, { side: 'B', n: 3, ends: false });
  return matchId;
}

/** The imported live match goes on where it stopped: the scorer appends to it on the new device. */
async function expectStillScorable(h: Harness, source: Played, matchId: string): Promise<void> {
  const copy: Played = { ...source, h, nextEvent: source.nextEvent };
  await score(copy, matchId, { side: 'A', n: 11, ends: true });
}

/**
 * A device with other data (another "me", player and league with a match): a file with one broken reference is
 * refused and changes nothing; the right file replaces everything.
 */
async function overOtherData(
  makeStore: MakeStore,
  source: Played,
  ids: Tournaments,
  { file, original }: { file: ExportFile; original: Awaited<ReturnType<typeof everything>> },
): Promise<void> {
  // Its own ids: the other device's records must not share an id with the file's (`SequentialIds` restart).
  const other = await openCore(makeStore, new SequentialIds(0x1_0000));
  const zed = await setUpMe(other, 'Zed');
  const yan = await newPlayer(other, zed, 'Yan');
  const leagueId = await newLeague(other, zed, 'Elsewhere', [yan]);
  const theirMatch = await recordJ3(other, zed, { leagueId, a: zed.actor, b: yan });
  const before = await exportOf(other, zed);

  const [membership, ...rest] = file.records.membership;
  const broken = {
    ...file,
    records: {
      ...file.records,
      membership: [{ ...membership, playerId: '00000000-9999-7000-8000-000000000001' }, ...rest],
    },
  };
  expect(await other.core.data.import(zed, { file: broken, confirmed: true })).toMatchObject({
    ok: false,
    error: { code: 'IMPORT_INVALID', details: { step: 'reference', kind: 'membership' } },
  });
  expect((await exportOf(other, zed)).records).toEqual(before.records);

  const imported = must(await other.core.data.import(zed, { file, confirmed: true }), 'import');
  expect(imported.device.counts).toEqual(countsOf(before));
  const ctx = source.ctx;
  expect(await everything(other, ctx, source.leagueId, ids)).toEqual(original);
  expect(await other.core.matches.get(ctx, { matchId: theirMatch })).toMatchObject({
    ok: false,
    error: { code: 'MATCH_NOT_FOUND' },
  });
  const players = must(await other.core.players.list(ctx, {}), 'players.list');
  expect(players.map((x) => x.id)).not.toContain(zed.actor);
  expect(players.map((x) => x.id)).not.toContain(yan);
}
