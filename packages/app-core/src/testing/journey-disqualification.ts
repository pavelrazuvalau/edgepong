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

/**
 * TR-12 (ITTF Reg 3.5.2.9 / 3.5.2.11) through `createAppCore`: in a group of 4, the fourth seed loses two matches by
 * disqualification (`tournaments.recordResult`) → its third fixture is a derived walkover for the opponent, no
 * result can be recorded on it (`FIXTURE_NOT_READY`), and its standing row is flagged `disqualified` with its rank
 * as computed. A correction that turns the second disqualification into a played 3–1 (`tournaments.correctResult`)
 * reopens the fixture and clears the flag. Nothing is stored for it: the view is derived on read.
 */
export async function journeyDisqualification(makeStore: MakeStore): Promise<void> {
  const p = await drawn(makeStore);
  const v = await viewOf(p);
  const out = defined(v.entries[3], 'the fourth seed').playerId;
  const own = stageOf(v, 'grp').fixtures.filter((f) =>
    [sideOf(f, 'A'), sideOf(f, 'B')].includes(out),
  );
  expect(own).toHaveLength(3);
  const first = defined(own[0], 'fixture 1');
  const second = defined(own[1], 'fixture 2');
  const third = defined(own[2], 'fixture 3');
  const winnerOver = (f: FixtureView): Side => (sideOfPlayer(f, out) === 'A' ? 'B' : 'A');

  await record(p, first.id, disqualifiedLoser(winnerOver(first)));
  const once = await viewOf(p);
  expect(fixtureOf(once, third.id)).toMatchObject({ status: 'ready', derived: false });
  expect(rowOf(once, out).disqualified, 'one disqualification: still in').toBe(false);

  await record(p, second.id, disqualifiedLoser(winnerOver(second)));
  const twice = await viewOf(p);
  const thirdFixture = fixtureOf(twice, third.id);
  expect(thirdFixture).toMatchObject({
    status: 'done',
    derived: true,
    outcome: { kind: 'walkover', winner: winnerOver(third) },
    matchId: null,
  });
  const input = {
    tournamentId: p.tournamentId,
    fixtureId: thirdFixture.id,
    outcome: played31('A'),
    confirmation: { confirmed: true },
  };
  expect(await p.h.core.tournaments.recordResult(p.ctx, input)).toEqual({
    ok: false,
    error: { code: 'FIXTURE_NOT_READY', details: { fixtureId: thirdFixture.id, status: 'done' } },
  });
  const flagged = stageOf(twice, 'grp').standings;
  expect(flagged.map((s) => [s.playerId, s.disqualified])).toEqual(
    flagged.map((s) => [s.playerId, s.playerId === out]),
  );
  expect(rowOf(twice, out)).toMatchObject({ rank: 4, played: 3, lost: 3, matchPoints: 0 });

  const correction = {
    tournamentId: p.tournamentId,
    fixtureId: second.id,
    outcome: played31(winnerOver(second)),
    reason: 'the disqualification was overturned on appeal',
    confirmation: { confirmed: true },
  };
  must(await p.h.core.tournaments.correctResult(p.ctx, correction), 'tournaments.correctResult');
  const corrected = await viewOf(p);
  expect(fixtureOf(corrected, thirdFixture.id)).toMatchObject({
    status: 'ready',
    derived: false,
    outcome: null,
  });
  expect(stageOf(corrected, 'grp').pending).toContain(thirdFixture.id);
  expect(rowOf(corrected, out).disqualified, 'one disqualification again: back in').toBe(false);
}

const rowOf = (v: Awaited<ReturnType<typeof viewOf>>, playerId: string) =>
  defined(
    stageOf(v, 'grp').standings.find((s) => s.playerId === playerId),
    `standing of ${playerId}`,
  );

/** Four players in a league and a tournament of them drawn by hand in that order. */
async function drawn(makeStore: MakeStore): Promise<Played> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const players = [ctx.actor];
  for (const name of ['Bob', 'Cid', 'Dan']) players.push(await newPlayer(h, ctx, name));
  const leagueId = await newLeague(h, ctx, 'Club', players.slice(1));
  const create = { leagueId, name: 'DQ Cup', rated: true, plan: PLAN };
  const draft = must(await h.core.tournaments.create(ctx, create), 'tournaments.create');
  const p: Played = { h, ctx, leagueId, tournamentId: draft.id, nextEvent: 1 };
  for (const playerId of players) {
    const input = { tournamentId: p.tournamentId, playerId };
    must(await h.core.tournaments.addEntry(ctx, input), 'tournaments.addEntry');
  }
  const draw = { tournamentId: p.tournamentId, method: 'manual', order: players };
  must(await h.core.tournaments.draw(ctx, draw), 'tournaments.draw');
  return p;
}
