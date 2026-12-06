import type {
  FixtureView,
  SideView,
  StandingView,
  TournamentSummaryView,
  TournamentView,
} from '@edgepong/contracts';
import type {
  EntryId,
  Fixture,
  SlotSource,
  StageProjection,
  TournamentProjection,
  TournamentStanding,
} from '@edgepong/domain/tournament';
import { occupies, type MatchRecord } from '../matches/index.js';
import { inSeedOrder } from './entry-order.js';
import { versionOf, type TournamentRead } from './tournament-reader.js';

/** A real entry is its player (`entryId` = player id); an open slot names its source; else nobody yet. */
const sideView = (entry: EntryId | null, slot: SlotSource | undefined): SideView => {
  if (entry !== null) return { kind: 'player', playerId: entry };
  if (slot === undefined) return { kind: 'empty' };
  const { stageId, groupId, position } = slot;
  return { kind: 'slot', stageId, position, ...(groupId === undefined ? {} : { groupId }) };
};

/**
 * The match a fixture shows: the one that holds it (live, or with a result) when there is one, else the latest
 * kept one (voided, or abandoned without an outcome), else none.
 */
function matchesByFixture(matches: readonly MatchRecord[]): ReadonlyMap<string, MatchRecord> {
  const shown = new Map<string, MatchRecord>();
  for (const m of matches) {
    if (m.tournament === null) continue;
    const current = shown.get(m.tournament.fixtureId);
    const replaces =
      current === undefined || (!occupies(current) && (occupies(m) || m.id > current.id));
    if (replaces) shown.set(m.tournament.fixtureId, m);
  }
  return shown;
}

const fixtureView = (f: Fixture, match: MatchRecord | undefined): FixtureView => ({
  id: f.id,
  round: f.round,
  ...(f.groupId === undefined ? {} : { groupId: f.groupId }),
  a: sideView(f.a, f.aSlot),
  b: sideView(f.b, f.bSlot),
  status: f.status,
  outcome: f.outcome ?? null,
  matchId: match?.id ?? null,
  matchStatus: match?.status ?? null,
  derived: f.derived === true,
});

/** A standing row; `disqualified` (TR-12) passes through with the rest. */
const standingView = ({ entryId, groupId, ...row }: TournamentStanding): StandingView => ({
  playerId: entryId,
  ...(groupId === undefined ? {} : { groupId }),
  ...row,
});

function stageView(
  stage: StageProjection,
  matches: ReadonlyMap<string, MatchRecord>,
): TournamentView['stages'][number] {
  return {
    stageId: stage.stageId,
    formatId: stage.formatId,
    fixtures: stage.fixtures.map((f) => fixtureView(f, matches.get(f.id))),
    pending: stage.pending.map((f) => f.id),
    standings: stage.standings.map(standingView),
    ...(stage.drawNotes === undefined ? {} : { drawNotes: stage.drawNotes }),
  };
}

/** The list row of a tournament; `complete` from its projection (false for a draft). */
export const toSummaryView = (
  read: TournamentRead,
  projection: TournamentProjection | null,
): TournamentSummaryView => {
  const { id, leagueId, name, startsOn, endsOn, rated, status } = read.tournament;
  return {
    id,
    leagueId,
    name,
    startsOn,
    endsOn,
    rated,
    status,
    complete: projection?.complete ?? false,
    version: versionOf(read),
  };
};

/**
 * Everything a tournament screen needs (spec 4b §5.5), no display names. A draft (`projection` null) has no
 * stages and is not complete; a drawn or cancelled one shows its projection, with each fixture's linked match, and
 * its final standings once complete.
 */
export function toTournamentView(
  read: TournamentRead,
  projection: TournamentProjection | null,
): TournamentView {
  const matches = matchesByFixture(read.matches);
  return {
    ...toSummaryView(read, projection),
    plan: read.tournament.plan,
    entries: inSeedOrder(read.entries).map((e) => ({
      playerId: e.playerId,
      seed: e.seed,
      withdrawn: e.withdrawnAt !== null,
    })),
    stages: projection?.stages.map((s) => stageView(s, matches)) ?? [],
    // Spec 4b §5.5: final standings only once complete; the domain ranks eliminated entries before that.
    finalStandings:
      projection?.complete === true ? projection.finalStandings.map(standingView) : [],
  };
}
