import type { ScoreEvent } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import { addMember, createLeague } from '../leagues/index.js';
import { recordResult, startMatch } from '../matches/index.js';
import type { LeagueId } from '../shared/ids.js';
import type { Store } from '../shared/store.js';
import { ACTOR_ID, seedPlayer, setup } from './use-case-setup.js';

/** The second member of `leagueWithTwo()`. */
export const OPPONENT_ID = '00000000-0002-7000-8000-000000000001' as PlayerId;

/** ITTF 11-point rules, best of one: a match is over after one game. */
export const BO1 = {
  gamesToWin: 1,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
} as const;

/** Test wiring with a league whose members are the actor (owner) and `OPPONENT_ID` (spec files only). */
export async function leagueWithTwo(name = 'Office') {
  const s = setup();
  await seedPlayer(s.deps, 1, ACTOR_ID);
  await seedPlayer(s.deps, 2, OPPONENT_ID);
  const league = await createLeague(s.deps)(s.ctx, { name });
  if (!league.ok) throw new Error('leagueWithTwo: createLeague failed');
  const leagueId = league.value.value.id as LeagueId;
  const member = await addMember(s.deps)(s.ctx, { leagueId, playerId: OPPONENT_ID });
  if (!member.ok) throw new Error('leagueWithTwo: addMember failed');
  return { ...s, leagueId };
}

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

/** What a match spec checks after a command: the stored match, its event log and its league's watermark. */
export const storedMatch = (s: Setup, matchId: string) =>
  s.deps.store.read(async (tx) => ({
    match: await tx.get('match', matchId),
    events: await tx.byIndex('matchEvent', 'byMatch', matchId),
    history: await tx.get('leagueHistory', s.leagueId),
  }));

/** Starts a live Bo1 match actor (A) vs opponent (B), A serving first; returns its id. */
export async function startBo1(s: Setup, leagueId = s.leagueId, rated = true): Promise<string> {
  const r = await startMatch(s.deps)(s.ctx, {
    leagueId,
    a: ACTOR_ID,
    b: OPPONENT_ID,
    rules: BO1,
    rated,
    firstServer: 'A',
    leftSide: 'A',
  });
  if (!r.ok) throw new Error(`startBo1: ${r.error.code}`);
  return r.value.value.id;
}

/** A deterministic scorer event id (UUID v7 shape), distinct from `SequentialIds` output. */
export const eventIdOf = (n: number): string =>
  `00000000-ffff-7000-8000-${n.toString(16).padStart(12, '0')}`;

/** Gives `events` the ids `eventIdOf(from)`, `eventIdOf(from + 1)`, … */
export const batch = (from: number, events: readonly ScoreEvent[]) =>
  events.map((event, i) => ({ eventId: eventIdOf(from + i), event }));

/** `n` points won by `side`. */
export const points = (side: 'A' | 'B', n: number): ScoreEvent[] =>
  Array.from({ length: n }, () => ({ type: 'point.won', side }));

/**
 * A store whose commits wait until `n` are pending, then run in arrival order: every command's read sees the
 * same snapshot, without relying on timing (deterministic races).
 */
export function commitsTogether(inner: Store, n: number): Store {
  const pending: (() => void)[] = [];
  return {
    read: (fn) => inner.read(fn),
    replaceAll: (records, within) => inner.replaceAll(records, within),
    commit: (changes) =>
      new Promise((resolve, reject) => {
        pending.push(() => {
          inner.commit(changes).then(resolve, reject);
        });
        if (pending.length === n) for (const run of pending.splice(0)) run();
      }),
  };
}

/**
 * A store that holds the next commit: `committing` resolves once a command has read and asks to commit, and the
 * commit goes through only after `release()`. Another writer can commit in between, deterministically.
 */
export function holdNextCommit(inner: Store) {
  let release = (): void => undefined;
  let requested = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const committing = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const store: Store = {
    read: (fn) => inner.read(fn),
    replaceAll: (records, within) => inner.replaceAll(records, within),
    commit: async (changes) => {
      requested();
      await released;
      return inner.commit(changes);
    },
  };
  return { store, committing, release: () => release() };
}

/** Journey J3: "3:1, 11-7 9-11 11-5 11-8", won by A, in the league default (ITTF 11, best of five). */
export const J3_OUTCOME = {
  kind: 'played',
  winner: 'A',
  games: [
    [11, 7],
    [9, 11],
    [11, 5],
    [11, 8],
  ],
} as const;

/** Records J3 (or `patch` over it) actor (A) vs opponent (B), confirmed; returns the match id. */
export async function recordJ3(s: Setup, patch: Record<string, unknown> = {}): Promise<string> {
  const r = await recordResult(s.deps)(s.ctx, {
    leagueId: s.leagueId,
    a: ACTOR_ID,
    b: OPPONENT_ID,
    rated: true,
    outcome: J3_OUTCOME,
    confirmation: { confirmed: true },
    ...patch,
  });
  if (!r.ok) throw new Error(`recordJ3: ${r.error.code}`);
  return r.value.value.id;
}
