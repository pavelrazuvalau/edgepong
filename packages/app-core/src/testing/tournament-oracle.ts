import type { TournamentView } from '@edgepong/contracts';
import {
  projectTournament,
  type EntryId,
  type Fixture,
  type FixtureId,
  type GivenResult,
  type ProjectionInput,
  type TournamentProjection,
  type TournamentStanding,
} from '@edgepong/domain/tournament';
import type { MatchRecord } from '../matches/match.record.js';
import type { Store } from '../shared/store.js';
import { toDomainPlan } from '../tournaments/plan-check.js';
import { defined } from './journey-harness.js';

/** The domain projection, or a thrown error naming the tournament (the oracle never sees corrupt data). */
function projected(tournamentId: string, input: ProjectionInput): TournamentProjection {
  const r = projectTournament(input);
  if (!r.ok) throw new Error(`oracle: ${tournamentId} does not project (${r.error.code})`);
  return r.value;
}

/**
 * A linked match that gives its fixture a result: finished, or abandoned with an outcome (spec 4b §4.1); `at` = its
 * `updatedAt` (TR-12).
 */
const resultOf = (m: MatchRecord): GivenResult[] =>
  m.tournament !== null &&
  m.deletedAt === null &&
  m.outcome !== null &&
  (m.status === 'finished' || m.status === 'abandoned')
    ? [{ fixtureId: m.tournament.fixtureId, outcome: m.outcome, at: m.updatedAt }]
    : [];

/**
 * The projection of tournament `tournamentId` straight from its stored level-0 records and the domain's
 * `projectTournament` (spec 4b §9 invariants), independent of the core's reader, projection input and view: null
 * for a draft. Results go in play order — stage, round, then fixture id — learnt from the draw alone.
 */
export async function expectedProjection(
  store: Pick<Store, 'read'>,
  tournamentId: string,
): Promise<TournamentProjection | null> {
  const stored = await store.read(async (tx) => ({
    tournament: await tx.get('tournament', tournamentId),
    entries: await tx.byIndex('tournamentEntry', 'byTournament', tournamentId),
    matches: await tx.byIndex('match', 'byTournament', tournamentId),
  }));
  const { tournament } = stored;
  if (tournament === undefined) throw new Error(`oracle: no tournament ${tournamentId}`);
  if (tournament.draw === null) return null;
  const draw = {
    plan: toDomainPlan(tournament.plan),
    entries: stored.entries
      .map((e) => ({
        entryId: e.playerId as string as EntryId,
        seed: defined(e.seed, `seed of ${e.playerId}`),
      }))
      .sort((x, y) => x.seed - y.seed),
    seed: tournament.draw.seed,
  };
  // Play order: a fixture's stage, then its round, then its id (the id order breaks ties within a round).
  const skeleton = projected(tournamentId, { ...draw, results: [] });
  const fixtures = skeleton.stages.flatMap((s, k) =>
    s.fixtures.map((f) => ({ id: f.id, rank: k * 1_000 + f.round })),
  );
  const rank = new Map(
    fixtures
      .sort((x, y) => x.rank - y.rank || Number(x.id > y.id) - Number(x.id < y.id))
      .map((f, i) => [f.id, i]),
  );
  const position = (r: GivenResult) => defined(rank.get(r.fixtureId), `fixture ${r.fixtureId}`);
  const results = stored.matches.flatMap(resultOf).sort((x, y) => position(x) - position(y));
  return projected(tournamentId, {
    ...draw,
    results,
    withdrawn: stored.entries.flatMap((e) =>
      e.withdrawnAt === null
        ? []
        : [{ entryId: e.playerId as string as EntryId, at: e.withdrawnAt }],
    ),
    occupied: stored.matches.flatMap((m): FixtureId[] =>
      m.status === 'live' && m.tournament !== null ? [m.tournament.fixtureId] : [],
    ),
  });
}

/** What a fixture of the view and of the projection must agree on. */
const fixtureFacts = (f: Fixture) => ({
  id: f.id,
  round: f.round,
  groupId: f.groupId,
  a: f.a,
  b: f.b,
  status: f.status,
  outcome: f.outcome ?? null,
  derived: f.derived === true,
});

const viewFixtureFacts = (f: TournamentView['stages'][number]['fixtures'][number]) => ({
  id: f.id,
  round: f.round,
  groupId: f.groupId,
  a: f.a.kind === 'player' ? f.a.playerId : null,
  b: f.b.kind === 'player' ? f.b.playerId : null,
  status: f.status,
  outcome: f.outcome,
  derived: f.derived,
});

const standingFacts = ({ entryId, groupId, ...row }: TournamentStanding) => ({
  playerId: entryId,
  groupId,
  ...row,
});

const viewStandingFacts = ({
  groupId,
  ...row
}: TournamentView['stages'][number]['standings'][number]) => ({ groupId, ...row });

/** The projection-derived part of a view: fixtures, pending, standings, completion and final standings. */
export function projectedFacts(view: TournamentView) {
  return {
    complete: view.complete,
    stages: view.stages.map((s) => ({
      stageId: s.stageId,
      fixtures: s.fixtures.map(viewFixtureFacts),
      pending: s.pending,
      standings: s.standings.map(viewStandingFacts),
    })),
    finalStandings: view.finalStandings.map(viewStandingFacts),
  };
}

/** The same facts from a domain projection (null: a draft); final standings only once complete (spec 4b §5.5). */
export function oracleFacts(projection: TournamentProjection | null) {
  return {
    complete: projection?.complete ?? false,
    stages: (projection?.stages ?? []).map((s) => ({
      stageId: s.stageId,
      fixtures: s.fixtures.map(fixtureFacts),
      pending: s.pending.map((f) => f.id as string),
      standings: s.standings.map(standingFacts),
    })),
    finalStandings:
      projection?.complete === true ? projection.finalStandings.map(standingFacts) : [],
  };
}
