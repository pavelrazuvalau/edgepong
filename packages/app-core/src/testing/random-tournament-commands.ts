import type { FixtureView, TournamentView } from '@edgepong/contracts';
import { shuffle } from '@edgepong/domain';
import { defined, must } from './journey-harness.js';
import { BO1 } from './match-fixtures.js';
import { oneIn, pick, randomOutcome } from './random-outcomes.js';
import { activeMembers, confirmation, outcomeOf, playSome, type World } from './random-world.js';
import { KNOCKOUT_PLAN, POOL_THEN_FINAL_PLAN } from './tournament-fixtures.js';

/** The tournament commands of the invariant suite (spec 4b §9), with their weights. */
export const TOURNAMENT_WEIGHTS = {
  tournamentCreate: 2,
  tournamentEnter: 1,
  tournamentDraw: 2,
  tournamentRecord: 4,
  tournamentLive: 3,
  tournamentVoid: 1,
  tournamentCorrect: 2,
  tournamentWithdraw: 1,
  tournamentUndoDraw: 1,
  tournamentCancel: 1,
} as const;

export type TournamentCommandKind = keyof typeof TOURNAMENT_WEIGHTS;

/** Tournament commands whose events refresh the rating (a result or a correction). */
export const TOURNAMENT_MATCH_COMMANDS: readonly TournamentCommandKind[] = [
  'tournamentRecord',
  'tournamentCorrect',
];

/** A knockout with a third-place match: its plan differs from `KNOCKOUT_PLAN` by one flag. */
const KNOCKOUT_THIRD_PLACE = {
  stages: [{ ...KNOCKOUT_PLAN.stages[0], config: { thirdPlace: true, rules: BO1 } }],
};
const PLANS = [KNOCKOUT_PLAN, KNOCKOUT_THIRD_PLACE, POOL_THEN_FINAL_PLAN];

/** The views of the league's tournaments with `status`. */
async function tournamentsOf(
  w: World,
  leagueId: string,
  status: TournamentView['status'],
): Promise<TournamentView[]> {
  const { core } = w.h;
  const list = must(await core.tournaments.list(w.ctx, { leagueId }), 'tournaments.list');
  const views = [];
  for (const t of list.filter((x) => x.status === status)) {
    views.push(must(await core.tournaments.get(w.ctx, { tournamentId: t.id }), 'tournaments.get'));
  }
  return views;
}

/** A random drawn tournament of the league and one of its fixtures that `accepts`, or undefined. */
async function someFixture(
  w: World,
  leagueId: string,
  accepts: (f: FixtureView, v: TournamentView) => boolean,
): Promise<{ readonly v: TournamentView; readonly f: FixtureView } | undefined> {
  const choices = (await tournamentsOf(w, leagueId, 'drawn')).flatMap((v) =>
    v.stages.flatMap((s) => s.fixtures.filter((f) => accepts(f, v)).map((f) => ({ v, f }))),
  );
  return pick(w.random, choices);
}

/** A pending fixture (TR-8) that no live match holds: it takes a result or a new live match. */
const isOpen = (f: FixtureView, v: TournamentView): boolean =>
  f.matchStatus !== 'live' && v.stages.some((s) => s.pending.includes(f.id));

export const TOURNAMENT_RUN: Record<
  TournamentCommandKind,
  (w: World, leagueId: string) => Promise<string>
> = {
  // A draft with 3 or more of the league's active members entered (one draft per league at a time).
  tournamentCreate: async (w, leagueId) => {
    if ((await tournamentsOf(w, leagueId, 'draft')).length > 0) return 'skip';
    const input = {
      leagueId,
      name: `Cup ${w.nextTournament++}`,
      rated: !oneIn(w.random, 5),
      plan: pick(w.random, PLANS),
    };
    const created = must(await w.h.core.tournaments.create(w.ctx, input), 'tournaments.create');
    const field = shuffle(await activeMembers(w, leagueId), w.random);
    for (const playerId of field.slice(0, 3 + w.random.nextInt(field.length - 2))) {
      const entry = { tournamentId: created.id, playerId };
      must(await w.h.core.tournaments.addEntry(w.ctx, entry), 'tournaments.addEntry');
    }
    return 'ok';
  },
  // One entry in or out of a draft (TR-2).
  tournamentEnter: async (w, leagueId) => {
    const v = pick(w.random, await tournamentsOf(w, leagueId, 'draft'));
    if (v === undefined) return 'skip';
    const entered = new Set(v.entries.map((e) => e.playerId));
    const out = oneIn(w.random, 3) ? pick(w.random, [...entered]) : undefined;
    if (out !== undefined) {
      const input = { tournamentId: v.id, playerId: out };
      return outcomeOf(await w.h.core.tournaments.removeEntry(w.ctx, input));
    }
    const playerId = pick(
      w.random,
      (await activeMembers(w, leagueId)).filter((id) => !entered.has(id)),
    );
    if (playerId === undefined) return 'skip';
    const input = { tournamentId: v.id, playerId };
    return outcomeOf(await w.h.core.tournaments.addEntry(w.ctx, input));
  },
  // Only a field the draw accepts: 3 or more entries, all still active members (the draw re-checks them). An
  // entry who left the league is taken out of the draft first (`removeEntry` is this step then).
  tournamentDraw: async (w, leagueId) => {
    const v = pick(w.random, await tournamentsOf(w, leagueId, 'draft'));
    if (v === undefined) return 'skip';
    const active = new Set(await activeMembers(w, leagueId));
    const left = v.entries.find((e) => !active.has(e.playerId));
    if (left !== undefined) {
      const input = { tournamentId: v.id, playerId: left.playerId };
      return outcomeOf(await w.h.core.tournaments.removeEntry(w.ctx, input));
    }
    if (v.entries.length < 3) return 'skip';
    const method = defined(pick(w.random, ['rating', 'random', 'manual'] as const), 'a method');
    const order = shuffle(
      v.entries.map((e) => e.playerId),
      w.random,
    );
    const input = { tournamentId: v.id, method, ...(method === 'manual' ? { order } : {}) };
    return outcomeOf(await w.h.core.tournaments.draw(w.ctx, input));
  },
  tournamentRecord: async (w, leagueId) => {
    const chosen = await someFixture(w, leagueId, isOpen);
    if (chosen === undefined) return 'skip';
    const input = {
      tournamentId: chosen.v.id,
      fixtureId: chosen.f.id,
      outcome: randomOutcome(w.random, BO1),
      confirmation,
    };
    return outcomeOf(await w.h.core.tournaments.recordResult(w.ctx, input));
  },
  tournamentLive: async (w, leagueId) => {
    const chosen = await someFixture(w, leagueId, isOpen);
    if (chosen === undefined) return 'skip';
    const input = {
      tournamentId: chosen.v.id,
      fixtureId: chosen.f.id,
      firstServer: 'A',
      leftSide: 'B',
    };
    const started = await w.h.core.tournaments.startMatch(w.ctx, input);
    return started.ok ? playSome(w, started.value.id) : started.error.code;
  },
  // A live fixture match voided; with none live, one is started on an open fixture first, so every seed that
  // reaches a drawn tournament voids (the suite asserts that it does).
  tournamentVoid: async (w, leagueId) => {
    const chosen =
      (await someFixture(w, leagueId, (f) => f.matchStatus === 'live')) ??
      (await someFixture(w, leagueId, isOpen));
    if (chosen === undefined) return 'skip';
    const input = { tournamentId: chosen.v.id, fixtureId: chosen.f.id };
    if (chosen.f.matchStatus !== 'live') {
      const start = { ...input, firstServer: 'A', leftSide: 'A' };
      const started = await w.h.core.tournaments.startMatch(w.ctx, start);
      if (!started.ok) return started.error.code;
    }
    return outcomeOf(await w.h.core.tournaments.voidMatch(w.ctx, input));
  },
  // A correction that would void later results is confirmed with exactly the list the core reports (§5.3).
  tournamentCorrect: async (w, leagueId) => {
    const chosen = await someFixture(w, leagueId, (f) => f.matchStatus === 'finished');
    if (chosen === undefined) return 'skip';
    const input = {
      tournamentId: chosen.v.id,
      fixtureId: chosen.f.id,
      outcome: randomOutcome(w.random, BO1),
      reason: 'random correction',
      confirmation,
    };
    const first = await w.h.core.tournaments.correctResult(w.ctx, input);
    if (first.ok || first.error.code !== 'CORRECTION_AFFECTS_BRACKET') return outcomeOf(first);
    const confirmVoided = first.error.details.voided.map((x) => x.fixtureId);
    return outcomeOf(await w.h.core.tournaments.correctResult(w.ctx, { ...input, confirmVoided }));
  },
  tournamentWithdraw: async (w, leagueId) => {
    const v = pick(w.random, await tournamentsOf(w, leagueId, 'drawn'));
    const entry =
      v &&
      pick(
        w.random,
        v.entries.filter((e) => !e.withdrawn),
      );
    if (v === undefined || entry === undefined) return 'skip';
    const input = { tournamentId: v.id, playerId: entry.playerId };
    return outcomeOf(await w.h.core.tournaments.withdraw(w.ctx, input));
  },
  // Undo is allowed only while no match was ever linked, even a voided one (§5.1): those show a match id.
  tournamentUndoDraw: async (w, leagueId) => {
    const untouched = (await tournamentsOf(w, leagueId, 'drawn')).filter((v) =>
      v.stages.every((s) => s.fixtures.every((f) => f.matchId === null)),
    );
    const v = pick(w.random, untouched);
    if (v === undefined) return 'skip';
    return outcomeOf(await w.h.core.tournaments.undoDraw(w.ctx, { tournamentId: v.id }));
  },
  tournamentCancel: async (w, leagueId) => {
    const v = pick(w.random, await tournamentsOf(w, leagueId, 'drawn'));
    if (v === undefined) return 'skip';
    return outcomeOf(await w.h.core.tournaments.cancel(w.ctx, { tournamentId: v.id }));
  },
};
