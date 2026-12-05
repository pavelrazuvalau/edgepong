import type { MatchOutcome } from '@edgepong/contracts';
import { seededRandom, type PlayerId, type RandomSource } from '@edgepong/domain';
import { projectTournament } from '@edgepong/domain/tournament';
import { describe, test } from 'vitest';
import { addMember, createLeague } from '../leagues/index.js';
import { randomOutcome } from '../testing/random-outcomes.js';
import { ACTOR_ID, seedPlayer, setup } from '../testing/use-case-setup.js';
import { addEntry } from './commands/add-entry.command.js';
import { createTournament } from './commands/create-tournament.command.js';
import { drawTournament } from './commands/draw-tournament.command.js';
import { recordFixtureResult } from './commands/record-fixture-result.command.js';
import { projectFor, projectionInput } from './project.js';
import { getTournament } from './queries/get-tournament.query.js';
import { readTournament } from './tournament-reader.js';

const PLAYERS = 64;

const ITTF_BO5 = {
  gamesToWin: 3,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
} as const;

/**
 * Spec 4b §2 worst case without clubs (the core has no club key, spec 4b §11.1): 64 players, groups of 5, top 3
 * into the knockout (25 byes), a third-place match, Bo5 throughout.
 */
const PLAN = {
  stages: [
    {
      stageId: 'grp',
      formatId: 'round-robin-groups',
      config: { groupSize: 5, qualifiersPerGroup: 3, rules: ITTF_BO5 },
      advance: { kind: 'top-per-group', count: 3 },
    },
    {
      stageId: 'ko',
      formatId: 'single-elimination',
      config: { thirdPlace: true, rules: ITTF_BO5 },
    },
  ],
} as const;

/** Realistic outcomes (spec 4b §2): 5-game matches with deuces, ~8% walkovers, ~5% retirements. */
function outcome(random: RandomSource): MatchOutcome {
  const roll = random.nextInt(100);
  if (roll < 8) return { kind: 'walkover', winner: random.nextInt(2) === 0 ? 'A' : 'B' };
  const played = randomOutcome(random, ITTF_BO5);
  if (played.kind !== 'played' || roll >= 13) return played;
  // Retired during the last game: the games before it, then a partial game.
  return { kind: 'retired', winner: played.winner, games: [...played.games.slice(0, -1), [4, 3]] };
}

type Setup = ReturnType<typeof setup>;

/** A league of `PLAYERS` members (the actor first); returns its id and the players. */
async function league(s: Setup) {
  const players: PlayerId[] = [await seedPlayer(s.deps, 1, ACTOR_ID)];
  for (let n = 2; n <= PLAYERS; n += 1) players.push(await seedPlayer(s.deps, n));
  const created = await createLeague(s.deps)(s.ctx, { name: 'Bench' });
  if (!created.ok) throw new Error('createLeague failed');
  const leagueId = created.value.value.id;
  for (const playerId of players.slice(1)) {
    if (!(await addMember(s.deps)(s.ctx, { leagueId, playerId })).ok) throw new Error('addMember');
  }
  return { leagueId, players };
}

/** A drawn tournament of every member of a new league; returns its id. */
async function drawn(s: Setup): Promise<string> {
  const { leagueId, players } = await league(s);
  const create = { leagueId, name: 'Open 64', rated: true, plan: PLAN };
  const created = await createTournament(s.deps)(s.ctx, create);
  if (!created.ok) throw new Error(`createTournament: ${created.error.code}`);
  const tournamentId = created.value.value.id;
  for (const playerId of players) {
    if (!(await addEntry(s.deps)(s.ctx, { tournamentId, playerId })).ok) throw new Error('entry');
  }
  const r = await drawTournament(s.deps)(s.ctx, { tournamentId, method: 'random' });
  if (!r.ok) throw new Error(`draw: ${r.error.code}`);
  const byes = r.value.value.stages[1]?.fixtures.filter(
    (f) => f.round === 1 && (f.a.kind === 'empty' || f.b.kind === 'empty'),
  );
  if (byes?.length !== 25) throw new Error(`expected 25 byes, got ${byes?.length}`);
  return tournamentId;
}

/** Records a result for every pending fixture, round after round, until the tournament is complete. */
async function playToTheEnd(s: Setup, tournamentId: string): Promise<void> {
  const random = seededRandom('tournament-64');
  const get = getTournament(s.deps);
  for (;;) {
    const view = await get(s.ctx, { tournamentId });
    if (!view.ok) throw new Error(`get: ${view.error.code}`);
    if (view.value.complete) return;
    const pending = view.value.stages.flatMap((st) => st.pending);
    if (pending.length === 0) throw new Error('nothing pending before completion');
    for (const fixtureId of pending) {
      const confirmation = { confirmed: true } as const;
      const input = { tournamentId, fixtureId, outcome: outcome(random), confirmation };
      const r = await recordFixtureResult(s.deps)(s.ctx, input);
      if (!r.ok) throw new Error(`record ${fixtureId}: ${r.error.code}`);
    }
  }
}

/** The tournament, drawn and played to the end through the commands on the in-memory store. */
async function played() {
  const s = setup();
  const tournamentId = await drawn(s);
  await playToTheEnd(s, tournamentId);
  const read = await s.deps.store.read((tx) => readTournament(tx, tournamentId));
  if (read === undefined) throw new Error('readTournament');
  return { s, tournamentId, read, get: getTournament(s.deps) };
}

// Informational (spec 4b §2, §9: < 50 ms reference on CI hardware); `pnpm --filter @edgepong/app-core bench`.
describe('tournaments.get, 64 players, groups of 5, top 3, third place, all played, in-memory store', () => {
  test('the read path and its projections', async ({ bench }) => {
    const { s, tournamentId, read, get } = await played();
    await bench('tournaments.get (store read + 2 projections + view)', async () => {
      const r = await get(s.ctx, { tournamentId });
      if (!r.ok || !r.value.complete) throw new Error('expected a complete tournament');
    }).run();
    // Ruling R15: the read projects twice (the draw alone, to order the results; then with them).
    await bench('projectFor (both projections, no store)', () => {
      if (projectFor(read)?.complete !== true) throw new Error('expected complete');
    }).run();
    const input = projectionInput(read);
    await bench('projectTournament (the full projection once)', () => {
      const r = projectTournament(input);
      if (!r.ok || !r.value.complete) throw new Error('expected complete');
    }).run();
    await bench('projectTournament (the draw alone: the extra projection)', () => {
      if (!projectTournament({ ...input, results: [] }).ok) throw new Error('expected ok');
    }).run();
  });
});
