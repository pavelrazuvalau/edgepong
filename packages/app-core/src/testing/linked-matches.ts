import type { MatchOutcome, MatchRules } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import type { FixtureId } from '@edgepong/domain/tournament';
import {
  bumpMatchHistories,
  linkedMatchDraft,
  startedEvent,
  voidMatch,
  type MatchRecord,
} from '../matches/index.js';
import { ChangeSet } from '../shared/change-set.js';
import type { CoreDeps } from '../shared/deps.js';
import type { LeagueId, TournamentId } from '../shared/ids.js';

/** What a seeded linked match is played between and for. */
export interface LinkedSeed {
  readonly leagueId: string;
  readonly a: string;
  readonly b: string;
  readonly rules: MatchRules;
  readonly rated: boolean;
  readonly link: { readonly tournamentId: string; readonly fixtureId: string };
  readonly now: number;
  /** Given: a finished after-the-fact match, confirmed by `a`; absent: a live match with `match.started`. */
  readonly outcome?: MatchOutcome;
}

/**
 * Writes a tournament-linked match straight to the store (test code only), for specs that need a precise stored
 * state without going through the tournament commands — a linked match with no tournament around it, or one no
 * command writes (a result on a fixture the draw lacks or that still waits): built with the `matches` builders
 * and one commit, with the history bumps a command would add (`tournamentHistory`, and `leagueHistory` when it
 * counts for the rating).
 */
export async function seedLinkedMatch(
  deps: Pick<CoreDeps, 'store' | 'ids'>,
  seed: LinkedSeed,
): Promise<MatchRecord> {
  const { outcome, now } = seed;
  const common = {
    leagueId: seed.leagueId as LeagueId,
    a: seed.a as PlayerId,
    b: seed.b as PlayerId,
    rules: seed.rules,
    rated: seed.rated,
    link: {
      tournamentId: seed.link.tournamentId as TournamentId,
      fixtureId: seed.link.fixtureId as FixtureId,
    },
    playedAt: now,
    now,
  };
  const match =
    outcome === undefined
      ? linkedMatchDraft(deps, { ...common, mode: 'live', outcome: null, confirmation: null })
      : linkedMatchDraft(deps, {
          ...common,
          mode: 'after-the-fact',
          outcome,
          confirmation: { by: common.a, at: now },
        });
  const changes = await deps.store.read(async (tx) => {
    let set = ChangeSet.empty.put('match', match, null);
    if (outcome === undefined) {
      const start = { firstServer: 'A', leftSide: 'A' } as const;
      set = set.put('matchEvent', startedEvent(deps, match.id, start, now), null);
    }
    return bumpMatchHistories(tx, set, { before: null, after: match, now });
  });
  const committed = await deps.store.commit(changes);
  if (!committed.ok) throw new Error(`seedLinkedMatch: ${committed.error.code}`);
  return { ...match, version: 1 };
}

/** Voids a stored linked match with `voidMatch` in one commit (test code only). */
export async function commitVoid(
  deps: Pick<CoreDeps, 'store'>,
  matchId: string,
  now: number,
): Promise<void> {
  const changes = await deps.store.read(async (tx) => {
    const match = await tx.get('match', matchId);
    if (match === undefined) throw new Error(`commitVoid: no match ${matchId}`);
    return voidMatch(tx, ChangeSet.empty, match, now);
  });
  const committed = await deps.store.commit(changes);
  if (!committed.ok) throw new Error(`commitVoid: ${committed.error.code}`);
}
