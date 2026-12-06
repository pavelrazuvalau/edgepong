import type { FixtureView, MatchOutcome } from '@edgepong/contracts';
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
import {
  fixtureOf,
  record,
  sideOf,
  sideOfPlayer,
  stageOf,
  viewOf,
  type Played,
} from './journey-tournament-play.js';
import { BO1 } from './match-fixtures.js';

/** One group of 4, best of five (a correction to a played 3–1 must be possible). */
const PLAN = {
  stages: [
    {
      stageId: 'grp',
      formatId: 'round-robin-groups',
      config: { groupCount: 1, qualifiersPerGroup: 1, rules: { ...BO1, gamesToWin: 3 } },
    },
  ],
} as const;

type Side = 'A' | 'B';

/** Disqualification of the loser while `winner` led 11–5, 4–2 (an open match: valid for `disqualified`). */
const disqualifiedLoser = (winner: Side): MatchOutcome => ({
  kind: 'disqualified',
  winner,
  games:
    winner === 'A'
      ? [
          [11, 5],
          [4, 2],
        ]
      : [
          [5, 11],
          [2, 4],
        ],
});

/** A played 3–1 for `winner`. */
const played31 = (winner: Side): MatchOutcome => {
  const won: [number, number] = winner === 'A' ? [11, 7] : [7, 11];
  const lost: [number, number] = winner === 'A' ? [8, 11] : [11, 8];
  return { kind: 'played', winner, games: [won, lost, won, won] };
};

/** The DQ'd entry of `disqualifyTwice` and its three fixtures, in the order they were dealt with. */
export interface DisqualifiedTwice {
  readonly out: string;
  readonly first: FixtureView;
  readonly second: FixtureView;
  readonly third: FixtureView;
}

const winnerOver = (f: FixtureView, out: string): Side =>
  sideOfPlayer(f, out) === 'A' ? 'B' : 'A';

/**
 * In a drawn `dqCup`, the fourth seed loses two matches by disqualification (`tournaments.recordResult`): after
 * the first it is still in; after the second its third fixture is a derived walkover for the opponent and only its
 * standing row is flagged `disqualified`, rank 4 as computed.
 */
export async function disqualifyTwice(p: Played): Promise<DisqualifiedTwice> {
  const v = await viewOf(p);
  const out = defined(v.entries[3], 'the fourth seed').playerId;
  const own = stageOf(v, 'grp').fixtures.filter((f) =>
    [sideOf(f, 'A'), sideOf(f, 'B')].includes(out),
  );
  expect(own).toHaveLength(3);
  const first = defined(own[0], 'fixture 1');
  const second = defined(own[1], 'fixture 2');
  const third = defined(own[2], 'fixture 3');

  await record(p, first.id, disqualifiedLoser(winnerOver(first, out)));
  const once = await viewOf(p);
  expect(fixtureOf(once, third.id)).toMatchObject({ status: 'ready', derived: false });
  expect(rowOf(once, out).disqualified, 'one disqualification: still in').toBe(false);

  await record(p, second.id, disqualifiedLoser(winnerOver(second, out)));
  const twice = await viewOf(p);
  expect(fixtureOf(twice, third.id)).toMatchObject({
    status: 'done',
    derived: true,
    outcome: { kind: 'walkover', winner: winnerOver(third, out) },
    matchId: null,
  });
  const flagged = stageOf(twice, 'grp').standings;
  expect(flagged.map((s) => [s.playerId, s.disqualified])).toEqual(
    flagged.map((s) => [s.playerId, s.playerId === out]),
  );
  expect(rowOf(twice, out)).toMatchObject({ rank: 4, played: 3, lost: 3, matchPoints: 0 });
  return { out, first, second, third };
}

/**
 * TR-12 (ITTF Reg 3.5.2.9 / 3.5.2.11) through `createAppCore`: `disqualifyTwice`, then no result can be recorded on
 * the derived walkover (`FIXTURE_NOT_READY`), and a correction that turns the second disqualification into a played
 * 3–1 (`tournaments.correctResult`) reopens the fixture and clears the flag. Nothing is stored for it: the view is
 * derived on read.
 */
export async function journeyDisqualification(makeStore: MakeStore): Promise<void> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const players = [ctx.actor];
  for (const name of ['Bob', 'Cid', 'Dan']) players.push(await newPlayer(h, ctx, name));
  const leagueId = await newLeague(h, ctx, 'Club', players.slice(1));
  const p = await dqCup({ h, ctx, leagueId }, players);
  const { out, second, third } = await disqualifyTwice(p);

  const input = {
    tournamentId: p.tournamentId,
    fixtureId: third.id,
    outcome: played31('A'),
    confirmation: { confirmed: true },
  };
  expect(await p.h.core.tournaments.recordResult(p.ctx, input)).toEqual({
    ok: false,
    error: {
      code: 'FIXTURE_NOT_READY',
      details: { fixtureId: third.id, reason: 'not-pending', status: 'done' },
    },
  });

  const correction = {
    tournamentId: p.tournamentId,
    fixtureId: second.id,
    outcome: played31(winnerOver(second, out)),
    reason: 'the disqualification was overturned on appeal',
    confirmation: { confirmed: true },
  };
  must(await p.h.core.tournaments.correctResult(p.ctx, correction), 'tournaments.correctResult');
  const corrected = await viewOf(p);
  expect(fixtureOf(corrected, third.id)).toMatchObject({
    status: 'ready',
    derived: false,
    outcome: null,
  });
  expect(stageOf(corrected, 'grp').pending).toContain(third.id);
  expect(rowOf(corrected, out).disqualified, 'one disqualification again: back in').toBe(false);
}

const rowOf = (v: Awaited<ReturnType<typeof viewOf>>, playerId: string) =>
  defined(
    stageOf(v, 'grp').standings.find((s) => s.playerId === playerId),
    `standing of ${playerId}`,
  );

/** A tournament of four league members, drawn by hand in the order of `players` (a group of 4, best of five). */
export async function dqCup(
  { h, ctx, leagueId }: Pick<Played, 'h' | 'ctx' | 'leagueId'>,
  players: readonly string[],
): Promise<Played> {
  const create = { leagueId, name: 'DQ Cup', rated: true, plan: PLAN };
  const draft = must(await h.core.tournaments.create(ctx, create), 'tournaments.create');
  const p: Played = { h, ctx, leagueId, tournamentId: draft.id, nextEvent: 1 };
  for (const playerId of players) {
    const input = { tournamentId: p.tournamentId, playerId };
    must(await h.core.tournaments.addEntry(ctx, input), 'tournaments.addEntry');
  }
  const draw = { tournamentId: p.tournamentId, method: 'manual', order: [...players] };
  must(await h.core.tournaments.draw(ctx, draw), 'tournaments.draw');
  return p;
}
