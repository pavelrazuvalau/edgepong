import type { MemberView } from '@edgepong/contracts';
import type { RandomSource, Result } from '@edgepong/domain';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { Ctx } from '../shared/ctx.js';
import type { IdGenerator } from '../shared/id-generator.js';
import { must, newLeague, newPlayer, setUpMe, type Harness } from './journey-harness.js';
import { commitVoid, seedLinkedMatch } from './linked-matches.js';
import { BO1, eventIdOf } from './match-fixtures.js';
import { touchRatingState } from './racing-store.js';
import { oneIn, pick, randomLiveScript, randomOutcome } from './random-outcomes.js';
import { allMatches } from './rating-oracle.js';

/** The commands the invariant suite draws from (spec 4a §5.4), with their weights. */
const WEIGHTS = {
  createPlayer: 1,
  addMember: 2,
  removeMember: 1,
  playLive: 3,
  record: 6,
  correct: 3,
  setRated: 2,
  delete: 1,
  refresh: 2,
  seedLinked: 2,
  voidLinked: 1,
} as const;

export type CommandKind = keyof typeof WEIGHTS;

/** Match commands: their events refresh the rating, and the suite makes that refresh lose a race now and then. */
const MATCH_COMMANDS: ReadonlySet<CommandKind> = new Set([
  'playLive',
  'record',
  'correct',
  'setRated',
  'delete',
]);

/** A core with a profile, two leagues and four players in both, plus the random source of one seed. */
export interface World {
  readonly h: Harness;
  readonly ctx: Ctx;
  readonly random: RandomSource;
  readonly leagues: readonly string[];
  /** The next scorer event id number (`eventIdOf`). */
  nextEvent: number;
  nextPlayer: number;
  /** Ids of the tournament-linked matches the suite seeds straight into the store (`seedLinked`). */
  readonly seedIds: IdGenerator;
  nextFixture: number;
}

/** One drawn command: `outcome` is `ok`, the error code, or `skip` when nothing fit (e.g. no match yet). */
export interface Step {
  readonly kind: CommandKind;
  readonly leagueId: string;
  readonly outcome: string;
  /** Whether the rating refresh after it was made to lose a race, leaving the projection stale. */
  readonly raced: boolean;
}

export const isMatchCommand = (kind: CommandKind): boolean => MATCH_COMMANDS.has(kind);

export async function setUpWorld(h: Harness, random: RandomSource): Promise<World> {
  const ctx = await setUpMe(h);
  const players = [];
  for (const name of ['Bob', 'Cid', 'Dan', 'Eve']) players.push(await newPlayer(h, ctx, name));
  const leagues = [
    await newLeague(h, ctx, 'Office', players),
    await newLeague(h, ctx, 'Training', players),
  ];
  return {
    h,
    ctx,
    random,
    leagues,
    nextEvent: 1,
    nextPlayer: 1,
    seedIds: seedIds(),
    nextFixture: 1,
  };
}

/** UUID v7-shaped ids distinct from `SequentialIds` and `eventIdOf` output. */
function seedIds(): IdGenerator {
  let n = 0;
  return { next: () => `00000000-eeee-7000-8000-${(n++).toString(16).padStart(12, '0')}` };
}

/** The tournament every seeded linked match of a league belongs to (one per league, by its id). */
const tournamentOf = (leagueId: string): string =>
  `${leagueId.slice(0, 9)}dddd${leagueId.slice(13)}`;

function drawKind(random: RandomSource): CommandKind {
  const entries = Object.entries(WEIGHTS) as [CommandKind, number][];
  let n = random.nextInt(entries.reduce((sum, [, w]) => sum + w, 0));
  for (const [kind, weight] of entries) {
    if (n < weight) return kind;
    n -= weight;
  }
  throw new Error('drawKind: weights exhausted');
}

/** A command drawn but not run yet. */
export interface Drawn {
  readonly kind: CommandKind;
  readonly leagueId: string;
}

/** Draws the next command and the league it runs in. */
export function drawCommand(w: World): Drawn {
  const kind = drawKind(w.random);
  return { kind, leagueId: pick(w.random, w.leagues) ?? '' };
}

/** Runs a drawn command through the core and advances the clock by a second. */
export async function runCommand(w: World, { kind, leagueId }: Drawn): Promise<Step> {
  let raced = false;
  if (isMatchCommand(kind) && oneIn(w.random, 4)) {
    w.h.racing.beforeNextRatingCommit(async (store) => {
      raced = await touchRatingState(store, leagueId);
    });
  }
  const outcome = await RUN[kind](w, leagueId);
  // A command that changed nothing rated commits no refresh: its interloper must not fire later.
  w.h.racing.disarm();
  w.h.clock.advance(1000);
  return { kind, leagueId, outcome, raced };
}

const outcomeOf = (r: Result<unknown, AppCoreError>): string => (r.ok ? 'ok' : r.error.code);

const members = async (w: World, leagueId: string): Promise<readonly MemberView[]> =>
  must(await w.h.core.leagues.members(w.ctx, { leagueId }), 'leagues.members');

/** Two distinct active members of the league, or undefined when it has fewer. */
async function twoMembers(w: World, leagueId: string): Promise<[string, string] | undefined> {
  const active = (await members(w, leagueId)).filter((m) => m.active).map((m) => m.player.id);
  const a = pick(w.random, active);
  const b = pick(
    w.random,
    active.filter((id) => id !== a),
  );
  return a === undefined || b === undefined ? undefined : [a, b];
}

/**
 * A random league match (not linked to a tournament: the 4a commands refuse those) that is not deleted (and, with
 * `ended`, not live), or undefined.
 */
async function someMatch(w: World, leagueId: string, ended = false) {
  const matches = await allMatches(w.h.core, w.ctx, leagueId);
  return pick(
    w.random,
    matches.filter((m) => m.tournament === null && (!ended || m.status !== 'live')),
  );
}

/** Scores a live match with a random Bo1 script through `matches.appendEvents`: to its end, or only its body. */
async function playScript(w: World, matchId: string, toTheEnd: boolean): Promise<string> {
  const script = randomLiveScript(w.random);
  const batch = (events: typeof script.body) =>
    events.map((event) => ({ eventId: eventIdOf(w.nextEvent++), event }));
  const body = await w.h.core.matches.appendEvents(w.ctx, { matchId, events: batch(script.body) });
  if (!body.ok || !toTheEnd) return outcomeOf(body);
  const end = { matchId, events: batch(script.end), confirmation };
  return outcomeOf(await w.h.core.matches.appendEvents(w.ctx, end));
}

const confirmation = { confirmed: true } as const;

const RUN: Record<CommandKind, (w: World, leagueId: string) => Promise<string>> = {
  createPlayer: async (w) => {
    const n = w.nextPlayer++;
    const input = { displayName: `Random ${n}`, color: '#445566', initials: 'R' };
    return outcomeOf(await w.h.core.players.create(w.ctx, input));
  },
  addMember: async (w, leagueId) => {
    const active = new Set(
      (await members(w, leagueId)).filter((m) => m.active).map((m) => m.player.id),
    );
    const players = must(await w.h.core.players.list(w.ctx, {}), 'players.list');
    const player = pick(
      w.random,
      players.filter((p) => !active.has(p.id)),
    );
    if (player === undefined) return 'skip';
    return outcomeOf(await w.h.core.leagues.addMember(w.ctx, { leagueId, playerId: player.id }));
  },
  removeMember: async (w, leagueId) => {
    const removable = (await members(w, leagueId)).filter((m) => m.active && m.role !== 'owner');
    const member = pick(w.random, removable);
    if (member === undefined) return 'skip';
    const input = { leagueId, playerId: member.player.id };
    return outcomeOf(await w.h.core.leagues.removeMember(w.ctx, input));
  },
  record: async (w, leagueId) => {
    const pair = await twoMembers(w, leagueId);
    const leagues = must(await w.h.core.leagues.list(w.ctx, {}), 'leagues.list');
    const rules = leagues.find((l) => l.id === leagueId)?.defaultRules;
    if (pair === undefined || rules === undefined) return 'skip';
    const input = {
      leagueId,
      a: pair[0],
      b: pair[1],
      rated: !oneIn(w.random, 5),
      outcome: randomOutcome(w.random, rules),
      // Out of play order on purpose: a match entered late counts at its own time.
      playedAt: w.h.clock.now() - w.random.nextInt(1_000_000),
      confirmation,
    };
    return outcomeOf(await w.h.core.matches.recordResult(w.ctx, input));
  },
  playLive: async (w, leagueId) => {
    const pair = await twoMembers(w, leagueId);
    if (pair === undefined) return 'skip';
    const start = { leagueId, a: pair[0], b: pair[1], rules: BO1, firstServer: 'A', leftSide: 'B' };
    const started = await w.h.core.matches.start(w.ctx, start);
    if (!started.ok) return started.error.code;
    return playScript(w, started.value.id, true);
  },
  correct: async (w, leagueId) => {
    const match = await someMatch(w, leagueId, true);
    if (match === undefined) return 'skip';
    const outcome = randomOutcome(w.random, match.rules);
    const input = { matchId: match.id, outcome, reason: 'random correction', confirmation };
    return outcomeOf(await w.h.core.matches.correctResult(w.ctx, input));
  },
  setRated: async (w, leagueId) => {
    const match = await someMatch(w, leagueId);
    if (match === undefined) return 'skip';
    const input = { matchId: match.id, rated: !match.rated };
    return outcomeOf(await w.h.core.matches.setRated(w.ctx, input));
  },
  delete: async (w, leagueId) => {
    const match = await someMatch(w, leagueId);
    if (match === undefined) return 'skip';
    return outcomeOf(await w.h.core.matches.delete(w.ctx, { matchId: match.id }));
  },
  // Tournament matches before the tournament use cases exist (spec 4b §4.1): seeded through the store, a finished
  // one entered after the fact or a live one, then left as it is, scored a little, or scored to its end.
  seedLinked: async (w, leagueId) => {
    const pair = await twoMembers(w, leagueId);
    if (pair === undefined) return 'skip';
    const live = oneIn(w.random, 2);
    const match = await seedLinkedMatch(
      { store: w.h.racing.store, ids: w.seedIds },
      {
        leagueId,
        a: pair[0],
        b: pair[1],
        rules: BO1,
        rated: !oneIn(w.random, 5),
        link: { tournamentId: tournamentOf(leagueId), fixtureId: `f-${w.nextFixture++}` },
        now: w.h.clock.now(),
        ...(live ? {} : { outcome: randomOutcome(w.random, BO1) }),
      },
    );
    const plays = live ? w.random.nextInt(3) : 0;
    return plays === 0 ? 'ok' : playScript(w, match.id, plays === 2);
  },
  // `voidMatch` as a tournament cancel or correction uses it, on any linked match that is not voided yet.
  voidLinked: async (w, leagueId) => {
    const matches = await allMatches(w.h.core, w.ctx, leagueId);
    const match = pick(
      w.random,
      matches.filter((m) => m.tournament !== null && m.status !== 'voided'),
    );
    if (match === undefined) return 'skip';
    await commitVoid({ store: w.h.racing.store }, match.id, w.h.clock.now());
    return 'ok';
  },
  refresh: async (w, leagueId) => {
    const input = { leagueId, full: oneIn(w.random, 3) };
    return outcomeOf(await w.h.core.rating.refresh(w.ctx, input));
  },
};
