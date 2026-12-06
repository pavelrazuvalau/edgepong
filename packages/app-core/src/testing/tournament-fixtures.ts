import type { PlayerId } from '@edgepong/domain';
import { addMember } from '../leagues/index.js';
import { ChangeSet } from '../shared/change-set.js';
import type { CoreDeps } from '../shared/deps.js';
import { createTournament } from '../tournaments/commands/create-tournament.command.js';
import { addEntry } from '../tournaments/commands/add-entry.command.js';
import { BO1, leagueWithTwo } from './match-fixtures.js';
import { seedPlayer } from './use-case-setup.js';

/** One knockout stage of Bo1 matches, no third-place match. */
export const KNOCKOUT_PLAN = {
  stages: [
    {
      stageId: 'ko',
      formatId: 'single-elimination',
      config: { thirdPlace: false, rules: BO1 },
    },
  ],
} as const;

/** A knockout with a third-place match: its fixture id `ko-3rd` sorts before the semi-finals. */
export const KNOCKOUT_THIRD_PLACE_PLAN = {
  stages: [
    {
      stageId: 'ko',
      formatId: 'single-elimination',
      config: { thirdPlace: true, rules: BO1 },
    },
  ],
} as const;

/** One group of all entries, its top two into a final: the stage `final` sorts before `pool` by id. */
export const POOL_THEN_FINAL_PLAN = {
  stages: [
    {
      stageId: 'pool',
      formatId: 'round-robin-groups',
      config: { groupCount: 1, qualifiersPerGroup: 2, rules: BO1 },
      advance: { kind: 'top-per-group', count: 2 },
    },
    {
      stageId: 'final',
      formatId: 'single-elimination',
      config: { thirdPlace: false, rules: BO1 },
    },
  ],
} as const;

/** The id of the `n`-th extra member of `leagueWith` (n ≥ 3; 1 = the actor, 2 = the opponent). */
export const memberId = (n: number): PlayerId =>
  `00000000-${String(n).padStart(4, '0')}-7000-8000-000000000001` as PlayerId;

/** A league of `count` members (the actor, the opponent, then `memberId(3)`, …) (spec files only). */
export async function leagueWith(count: number) {
  const s = await leagueWithTwo();
  const players: PlayerId[] = [];
  for (let n = 3; n <= count; n += 1) {
    const playerId = await seedPlayer(s.deps, n);
    const added = await addMember(s.deps)(s.ctx, { leagueId: s.leagueId, playerId });
    if (!added.ok) throw new Error('leagueWith: addMember failed');
    players.push(playerId);
  }
  return s;
}

type Setup = Awaited<ReturnType<typeof leagueWith>>;

/** Creates a draft in the league of `s` with `plan` and enters `players`; returns its id. */
export async function draftWith(
  s: Setup,
  players: readonly string[],
  plan: object = KNOCKOUT_PLAN,
): Promise<string> {
  const created = await createTournament(s.deps)(s.ctx, {
    leagueId: s.leagueId,
    name: 'Cup',
    rated: true,
    plan,
  });
  if (!created.ok) throw new Error(`draftWith: ${created.error.code}`);
  const tournamentId = created.value.value.id;
  for (const playerId of players) {
    const added = await addEntry(s.deps)(s.ctx, { tournamentId, playerId });
    if (!added.ok) throw new Error(`draftWith: addEntry ${added.error.code}`);
  }
  return tournamentId;
}

/**
 * Draws a draft straight in the store (test code only, bypassing `tournaments.draw` and its seeding): the
 * entries get the seeds of `order` (best first), `draw` is a manual draw with the lot seed `seed`.
 */
export async function drawDirectly(
  deps: Pick<CoreDeps, 'store' | 'clock'>,
  tournamentId: string,
  order: readonly string[],
  seed = 'lot-seed',
): Promise<void> {
  const now = deps.clock.now();
  const changes = await deps.store.read(async (tx) => {
    const t = await tx.get('tournament', tournamentId);
    if (t === undefined) throw new Error(`drawDirectly: no tournament ${tournamentId}`);
    const { version, ...fields } = t;
    let set = ChangeSet.empty.put(
      'tournament',
      { ...fields, status: 'drawn', draw: { method: 'manual', seed, at: now }, updatedAt: now },
      version,
    );
    for (const e of await tx.byIndex('tournamentEntry', 'byTournament', tournamentId)) {
      const { version: v, ...entry } = e;
      const position = order.indexOf(e.playerId);
      if (position < 0) throw new Error(`drawDirectly: ${e.playerId} is not in the order`);
      set = set.put('tournamentEntry', { ...entry, seed: position + 1, updatedAt: now }, v);
    }
    return set;
  });
  const committed = await deps.store.commit(changes);
  if (!committed.ok) throw new Error(`drawDirectly: ${committed.error.code}`);
}

/** Overwrites fields of a stored tournament (test code only): stored states the commands never produce, or not yet. */
export async function patchTournament(
  deps: Pick<CoreDeps, 'store'>,
  id: string,
  patch: object,
): Promise<void> {
  const changes = await deps.store.read(async (tx) => {
    const t = await tx.get('tournament', id);
    if (t === undefined) throw new Error(`patchTournament: no tournament ${id}`);
    const { version, ...fields } = t;
    return ChangeSet.empty.put('tournament', { ...fields, ...patch }, version);
  });
  const committed = await deps.store.commit(changes);
  if (!committed.ok) throw new Error(`patchTournament: ${committed.error.code}`);
}

/** Overwrites fields of a stored entry (test code only, as `patchTournament`); returns the entry id. */
export async function patchEntry(
  deps: Pick<CoreDeps, 'store'>,
  tournamentId: string,
  playerId: string,
  patch: object,
): Promise<string> {
  const entry = await deps.store.read(
    async (tx) =>
      (await tx.byIndex('tournamentEntry', 'byTournamentPlayer', [tournamentId, playerId]))[0],
  );
  if (entry === undefined) throw new Error(`patchEntry: no entry of ${playerId}`);
  const { version, ...fields } = entry;
  const committed = await deps.store.commit(
    ChangeSet.empty.put('tournamentEntry', { ...fields, ...patch }, version),
  );
  if (!committed.ok) throw new Error(`patchEntry: ${committed.error.code}`);
  return entry.id;
}
