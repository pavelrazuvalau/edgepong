import type { TournamentView } from '@edgepong/contracts';
import { expect } from 'vitest';
import {
  defined,
  must,
  newLeague,
  newPlayer,
  openCore,
  setUpMe,
  type MakeStore,
} from './journey-harness.js';
import { recordJ3 } from './journey-results.js';
import {
  bo1,
  expectMoved,
  expectRatingFromLevelZero,
  favourite,
  fixtureOf,
  playLive,
  rankIn,
  record,
  score,
  sideOf,
  seedsOf,
  sideOfPlayer,
  stageOf,
  start,
  viewOf,
  type Played,
} from './journey-tournament-play.js';
import { BO1 } from './match-fixtures.js';

/** J4 (spec 4b §9): 3 groups of 4 by Elo seeding, the top 2 of each into an 8-draw (2 byes), Bo1 throughout. */
const J4_PLAN = {
  stages: [
    {
      stageId: 'grp',
      formatId: 'round-robin-groups',
      config: { groupCount: 3, qualifiersPerGroup: 2, rules: BO1 },
      advance: { kind: 'top-per-group', count: 2 },
    },
    { stageId: 'ko', formatId: 'single-elimination', config: { thirdPlace: false, rules: BO1 } },
  ],
} as const;

const NAMES = ['Bob', 'Cid', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jon', 'Kim', 'Lea'];

/** The tournament log keys J4 must show (the 4a owner's request: journeys show real log lines). */
const TOURNAMENT_LOG_KEYS = [
  'tournament.created',
  'tournament.drawn',
  'tournament.corrected',
  'match.voided',
  'tournament.withdrawal',
];

/**
 * J4 local (spec 4b §9) through `createAppCore`: create → 12 entries → draw by Elo → group matches live and after
 * the fact → top 2 → 8-draw with byes → a correction in a finished group that changes a qualifier and voids a
 * started knockout match, first rejected then confirmed → a withdrawal with a derived walkover → final standings.
 * Rated matches move the leaderboard; walkovers, recorded or derived, do not. Returns the played tournament (J9
 * exports it).
 */
export async function journeyJ4(makeStore: MakeStore): Promise<Played> {
  const p = await entered(makeStore);
  await drawByElo(p);
  await playGroups(p);
  const ko = await correctAQualifier(p);
  await withdrawAndFinish(p, ko);

  const lines = p.h.logger.lines;
  const keys = new Set(lines.map((l) => l.event));
  for (const key of TOURNAMENT_LOG_KEYS) expect(keys, `log key ${key}`).toContain(key);
  const text = JSON.stringify(lines.map((l) => l.fields));
  // 07 §4: ids, codes and counts only — no display name or tournament name as a word anywhere in a field.
  for (const name of ['Ann', ...NAMES, 'J4 Open'])
    expect(text).not.toMatch(new RegExp(`\\b${name}\\b`));
  return p;
}

/** Twelve players in a league (Ann beat Bob twice before: the top and bottom seeds) and a draft with all of them. */
async function entered(makeStore: MakeStore): Promise<Played> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const players = [ctx.actor];
  for (const name of NAMES) players.push(await newPlayer(h, ctx, name));
  const leagueId = await newLeague(h, ctx, 'Club', players.slice(1));
  const bob = defined(players[1], 'Bob');
  await recordJ3(h, ctx, { leagueId, a: ctx.actor, b: bob });
  await recordJ3(h, ctx, { leagueId, a: ctx.actor, b: bob });

  const create = { leagueId, name: 'J4 Open', rated: true, plan: J4_PLAN };
  const draft = must(await h.core.tournaments.create(ctx, create), 'tournaments.create');
  expect(draft).toMatchObject({ status: 'draft', complete: false, stages: [] });
  const p: Played = { h, ctx, leagueId, tournamentId: draft.id, nextEvent: 1 };
  for (const playerId of players) {
    const input = { tournamentId: p.tournamentId, playerId };
    must(await h.core.tournaments.addEntry(ctx, input), 'tournaments.addEntry');
  }
  expect((await viewOf(p)).entries).toHaveLength(12);
  return p;
}

/** TR-3 by rating: seeds follow the league rating (unrated players at the initial rating). */
async function drawByElo(p: Played): Promise<void> {
  const { core } = p.h;
  const input = { tournamentId: p.tournamentId, method: 'rating' };
  const drawn = must(await core.tournaments.draw(p.ctx, input), 'tournaments.draw');
  expect(drawn.status).toBe('drawn');

  const leagues = must(await core.leagues.list(p.ctx, {}), 'leagues.list');
  const initial = defined(leagues[0], 'the league').eloParams.initialRating;
  const rows = await expectRatingFromLevelZero(p);
  const rated = new Map(rows.map((r) => [r.playerId, r.rating]));
  const seeds = seedsOf(drawn);
  const seed = (id: string) => defined(seeds.get(id), `seed of ${id}`);
  const bySeed = [...seeds.keys()].sort((x, y) => seed(x) - seed(y));
  expect(bySeed.map(seed)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const ratings = bySeed.map((id) => rated.get(id) ?? initial);
  expect(ratings, 'seeds follow the rating').toEqual([...ratings].sort((x, y) => y - x));
  // Ann beat Bob twice: she is the top seed; Bob, the only player below the initial rating, the bottom one.
  const below = rows.filter((r) => r.rating < initial).map((r) => r.playerId);
  expect([bySeed[0], ...below]).toEqual([p.ctx.actor, bySeed[11]]);

  const grp = stageOf(drawn, 'grp');
  expect(grp.fixtures).toHaveLength(18);
  expect(new Set(grp.fixtures.map((f) => f.groupId)).size).toBe(3);
  const ko = stageOf(drawn, 'ko');
  const firstRound = ko.fixtures.filter((f) => f.round === 1);
  expect(firstRound).toHaveLength(4);
  // The two byes are known from the draw (an empty side); the group winners they wait for are not.
  const byes = firstRound.filter((f) => f.a.kind === 'empty' || f.b.kind === 'empty');
  expect(byes).toHaveLength(2);
  expect(firstRound.every((f) => f.status === 'waiting')).toBe(true);
  expect(ko.fixtures).toHaveLength(7);
}

/** Every group match won by the better seed: round 1 live, the rest after the fact. All rated, all counted. */
async function playGroups(p: Played): Promise<void> {
  const v = await viewOf(p);
  const before = await expectRatingFromLevelZero(p);
  for (const f of stageOf(v, 'grp').fixtures) {
    const winner = favourite(v, f);
    if (f.round === 1) await playLive(p, f.id, winner);
    else await record(p, f.id, bo1(winner));
  }
  const after = await viewOf(p);
  const grp = stageOf(after, 'grp');
  expect(grp.pending).toEqual([]);
  expect(grp.fixtures.every((f) => f.status === 'done' && f.matchStatus === 'finished')).toBe(true);
  expect(grp.standings.every((s) => s.played === 3 && !s.provisional)).toBe(true);
  const rows = await expectRatingFromLevelZero(p);
  for (const e of after.entries) {
    const was = before.find((r) => r.playerId === e.playerId)?.ratedMatches ?? 0;
    expect(rows.find((r) => r.playerId === e.playerId)?.ratedMatches).toBe(was + 3);
  }
  const ko = stageOf(after, 'ko');
  const firstRound = ko.fixtures.filter((f) => f.round === 1);
  expect(firstRound.map((f) => f.status).sort()).toEqual(['bye', 'bye', 'ready', 'ready']);
}

/** The knockout fixtures J4 plays after its correction. */
interface Knockout {
  /** The first-round fixture whose started match the correction voids. */
  readonly voidedId: string;
  /** The other first-round fixture with two players. */
  readonly otherId: string;
}

/**
 * TR-11: a knockout match starts with group G's runner-up; then G's 2–3 match is corrected (the third wins it),
 * which swaps the qualifier. The correction is rejected with the started match listed, writing nothing, then
 * confirmed: the knockout match is voided and its fixture is ready again with the new qualifier.
 */
async function correctAQualifier(p: Played): Promise<Knockout> {
  const { core } = p.h;
  const v = await viewOf(p);
  const standings = stageOf(v, 'grp').standings;
  const runnersUp = new Set(standings.filter((s) => s.rank === 2).map((s) => s.playerId));
  const ready = stageOf(v, 'ko').fixtures.filter((f) => f.round === 1 && f.status === 'ready');
  const first = defined(ready[0], 'a ready first-round fixture');
  const second = defined(ready[1], 'a second ready first-round fixture');
  // Of the four players in the two ready fixtures, three are runners-up: each fixture has at least one.
  const runnerUp = defined(
    [sideOf(first, 'A'), sideOf(first, 'B')].find((id) => runnersUp.has(id)),
    'a runner-up',
  );
  const groupId = defined(standings.find((s) => s.playerId === runnerUp)?.groupId, 'its group');
  const third = rankIn(standings, groupId, 3);
  const koMatch = await start(p, first.id);
  await score(p, koMatch, { side: 'A', n: 4, ends: false });

  const pair = [runnerUp, third].sort().join();
  const groupMatch = defined(
    stageOf(v, 'grp').fixtures.find((f) => [sideOf(f, 'A'), sideOf(f, 'B')].sort().join() === pair),
    'the 2–3 match of the group',
  );
  const ratingBefore = await expectRatingFromLevelZero(p);
  const beforeCorrection = await viewOf(p);
  const correction = {
    tournamentId: p.tournamentId,
    fixtureId: groupMatch.id,
    outcome: bo1(sideOfPlayer(groupMatch, third)),
    reason: 'the scores were swapped',
    confirmation: { confirmed: true },
  };
  expect(await core.tournaments.correctResult(p.ctx, correction)).toEqual({
    ok: false,
    error: {
      code: 'CORRECTION_AFFECTS_BRACKET',
      details: { voided: [{ fixtureId: first.id, matchId: koMatch }] },
    },
  });
  expect(await viewOf(p), 'a rejected correction writes nothing').toEqual(beforeCorrection);

  const confirmed = { ...correction, confirmVoided: [first.id] };
  must(await core.tournaments.correctResult(p.ctx, confirmed), 'tournaments.correctResult');
  expect(must(await core.matches.get(p.ctx, { matchId: koMatch }), 'matches.get').status).toBe(
    'voided',
  );
  const after = await viewOf(p);
  expect(rankIn(stageOf(after, 'grp').standings, groupId, 2)).toBe(third);
  const reopened = fixtureOf(after, first.id);
  expect(reopened).toMatchObject({ status: 'ready', matchId: koMatch, matchStatus: 'voided' });
  expect([sideOf(reopened, 'A'), sideOf(reopened, 'B')]).toContain(third);
  expect([sideOf(reopened, 'A'), sideOf(reopened, 'B')]).not.toContain(runnerUp);
  // The corrected group match is rated: the leaderboard follows the new winner.
  expect(await expectRatingFromLevelZero(p)).not.toEqual(ratingBefore);
  return { voidedId: first.id, otherId: second.id };
}

/**
 * The reopened fixture is played live (rated: both ratings move). A bye holder withdraws (TR-10); the other
 * first-round fixture is a recorded walkover, so the withdrawn player's semi-final becomes a derived walkover:
 * neither moves the leaderboard. Semi-final and final after the fact → complete, with final standings.
 */
async function withdrawAndFinish(p: Played, ko: Knockout): Promise<void> {
  const { core } = p.h;
  let v = await viewOf(p);
  const reopened = fixtureOf(v, ko.voidedId);
  let rows = await expectRatingFromLevelZero(p);
  await playLive(p, ko.voidedId, favourite(v, reopened));
  const afterLive = await expectRatingFromLevelZero(p);
  expectMoved(rows, afterLive, [sideOf(reopened, 'A'), sideOf(reopened, 'B')]);

  v = await viewOf(p);
  const semis = stageOf(v, 'ko').fixtures.filter((f) => f.round === 2);
  const waiting = defined(
    semis.find((f) => f.status === 'waiting'),
    'the semi-final of the other bye',
  );
  const readySemi = defined(
    semis.find((f) => f.status === 'ready'),
    'the ready semi-final',
  );
  // The bye holder is in the waiting semi-final already; its other side is not decided yet.
  const byeHolder = defined(
    [waiting.a, waiting.b].flatMap((s) => (s.kind === 'player' ? [s.playerId] : []))[0],
    'the bye holder',
  );
  const withdrawal = { tournamentId: p.tournamentId, playerId: byeHolder };
  const withdrawn = must(
    await core.tournaments.withdraw(p.ctx, withdrawal),
    'tournaments.withdraw',
  );
  expect(withdrawn.entries.find((e) => e.playerId === byeHolder)?.withdrawn).toBe(true);

  rows = await expectRatingFromLevelZero(p);
  const other = fixtureOf(v, ko.otherId);
  const walkoverWinner = sideOf(other, favourite(v, other));
  await record(p, ko.otherId, { kind: 'walkover', winner: favourite(v, other) });
  v = await viewOf(p);
  expect(fixtureOf(v, waiting.id)).toMatchObject({
    status: 'done',
    derived: true,
    matchId: null,
    outcome: { kind: 'walkover', winner: sideOfPlayer(fixtureOf(v, waiting.id), walkoverWinner) },
  });
  expect(
    await expectRatingFromLevelZero(p),
    'walkovers, recorded or derived, are not rated',
  ).toEqual(rows);

  await playTheRest(p, rows, { readySemiId: readySemi.id, byeHolder });
}

/**
 * The ready semi-final (rated: both ratings move) and the final after the fact; then the final standings: champion,
 * runner-up, and the two semi-final losers (rank 3 shared) — the played one, then the withdrawn bye holder.
 */
async function playTheRest(
  p: Played,
  rows: Awaited<ReturnType<typeof expectRatingFromLevelZero>>,
  { readySemiId, byeHolder }: { readonly readySemiId: string; readonly byeHolder: string },
): Promise<void> {
  let v = await viewOf(p);
  const semi = fixtureOf(v, readySemiId);
  const semiWinner = favourite(v, semi);
  await record(p, readySemiId, bo1(semiWinner));
  expectMoved(rows, await expectRatingFromLevelZero(p), [sideOf(semi, 'A'), sideOf(semi, 'B')]);
  v = await viewOf(p);
  const final = defined(
    stageOf(v, 'ko').fixtures.find((f) => f.round === 3),
    'the final',
  );
  expect(final.status).toBe('ready');
  const winner = favourite(v, final);
  await record(p, final.id, bo1(winner));
  const loserOf = (side: 'A' | 'B') => (side === 'A' ? 'B' : 'A');
  await expectFinished(p, [
    sideOf(final, winner),
    sideOf(final, loserOf(winner)),
    sideOf(semi, loserOf(semiWinner)),
    byeHolder,
  ]);
}

/** Complete: final standings of all 12 entries led by `top4`; the list says so too; levels 1 and 2 verify. */
async function expectFinished(p: Played, top4: readonly string[]): Promise<TournamentView> {
  const { core } = p.h;
  const v = await viewOf(p);
  expect(v.complete).toBe(true);
  expect(v.finalStandings).toHaveLength(12);
  const top = v.finalStandings.slice(0, 4);
  expect(top.map((r) => [r.playerId, r.rank])).toEqual(top4.map((id, n) => [id, [1, 2, 3, 3][n]]));
  const list = must(await core.tournaments.list(p.ctx, { leagueId: p.leagueId }), 'list');
  expect(list).toMatchObject([{ id: p.tournamentId, complete: true, status: 'drawn' }]);
  const input = { leagueId: p.leagueId };
  expect(await core.matches.verify(p.ctx, input)).toMatchObject({ ok: true, value: { ok: true } });
  expect(await core.rating.verify(p.ctx, input)).toMatchObject({
    ok: true,
    value: { ok: true, fresh: true },
  });
  await expectRatingFromLevelZero(p);
  return v;
}
