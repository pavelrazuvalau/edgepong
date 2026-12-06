import {
  parseMatchId,
  parsePlayerId,
  type MatchId,
  type PlayerId,
  type Result,
} from '@edgepong/domain';
import { DEFAULT_ELO_PARAMS } from '@edgepong/domain/rating';
import type { MatchRules } from '@edgepong/domain/scoring';
import type { FixtureId } from '@edgepong/domain/tournament';
import { expect } from 'vitest';
import { ratingEntryId } from '../rating/rating-entry.record.js';
import { ratingStandingId } from '../rating/rating-standing.record.js';
import type { RecordDraft } from '../shared/change-set.js';
import {
  parseEventId,
  parseLeagueId,
  parseMembershipId,
  parseTournamentId,
  type LeagueId,
  type TournamentId,
} from '../shared/ids.js';
import type { ConcurrentModification } from '../shared/store.js';
import { FakeClock } from './fake-clock.js';
import { SequentialIds } from './sequential-ids.js';

/** The deterministic sources one fixture set draws from. */
interface Gen {
  readonly ids: SequentialIds;
  readonly clock: FakeClock;
}

const rules = (gamesToWin: MatchRules['gamesToWin']): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const brand = <T>(parse: (s: string) => T | null, s: string): T => {
  const id = parse(s);
  if (id === null) throw new Error(`not a UUID v7: ${s}`);
  return id;
};

const stamps = ({ clock }: Gen) => ({ createdAt: clock.now(), updatedAt: clock.now() });

const player = (gen: Gen, displayName: string): RecordDraft<'player'> => ({
  id: brand(parsePlayerId, gen.ids.next()),
  ...stamps(gen),
  displayName,
  color: '#1e88e5',
  initials: displayName.slice(0, 2),
  accountId: null,
});

const league = (gen: Gen): RecordDraft<'league'> => ({
  id: brand(parseLeagueId, gen.ids.next()),
  ...stamps(gen),
  name: 'Office',
  defaultRules: rules(3),
  rating: { calculator: 'elo', params: { ...DEFAULT_ELO_PARAMS } },
  archivedAt: null,
});

const membership = (
  gen: Gen,
  leagueId: LeagueId,
  playerId: PlayerId,
): RecordDraft<'membership'> => ({
  id: brand(parseMembershipId, gen.ids.next()),
  ...stamps(gen),
  leagueId,
  playerId,
  role: 'player',
  removedAt: null,
});

/** A finished after-the-fact walkover for A, confirmed by A. */
const match = (
  gen: Gen,
  leagueId: LeagueId,
  [a, b]: readonly [PlayerId, PlayerId],
  playedAt: number,
): RecordDraft<'match'> => ({
  id: brand(parseMatchId, gen.ids.next()),
  ...stamps(gen),
  leagueId,
  a,
  b,
  players: [a, b],
  rules: rules(2),
  rated: true,
  mode: 'after-the-fact',
  status: 'finished',
  outcome: { kind: 'walkover', winner: 'A' },
  playedAt,
  endedAt: playedAt,
  confirmation: { by: a, at: playedAt },
  deletedAt: null,
  tournament: null,
});

const matchEvent = (
  gen: Gen,
  matchId: MatchId,
  seq: number,
  eventId: string,
): RecordDraft<'matchEvent'> => ({
  id: gen.ids.next(),
  ...stamps(gen),
  matchId,
  seq,
  eventId: brand(parseEventId, eventId),
  event: { type: 'point.won', side: 'A' },
  recordedAt: gen.clock.now(),
});

const standing = (
  gen: Gen,
  leagueId: LeagueId,
  playerId: PlayerId,
  rating: number,
): RecordDraft<'ratingStanding'> => ({
  id: ratingStandingId(leagueId, playerId),
  ...stamps(gen),
  leagueId,
  playerId,
  rating,
  ratedMatches: 1,
});

const entry = (
  gen: Gen,
  leagueId: LeagueId,
  matchId: MatchId,
  playerId: PlayerId,
): RecordDraft<'ratingEntry'> => ({
  id: ratingEntryId(matchId, playerId),
  ...stamps(gen),
  leagueId,
  matchId,
  playerId,
  before: 1500,
  after: 1510,
  delta: 10,
  k: 20,
});

/** A drawn single-stage knockout of `leagueId`, created by `by`. */
const tournament = (gen: Gen, leagueId: LeagueId, by: PlayerId): RecordDraft<'tournament'> => ({
  id: brand(parseTournamentId, gen.ids.next()),
  ...stamps(gen),
  leagueId,
  name: 'Spring Cup',
  startsOn: '2026-12-01',
  endsOn: '2026-12-02',
  rated: true,
  plan: { stages: [{ stageId: 'main', formatId: 'knockout', config: { thirdPlace: false } }] },
  status: 'drawn',
  draw: { method: 'random', seed: 'seed-1', at: gen.clock.now() },
  createdBy: by,
});

const tournamentEntry = (
  gen: Gen,
  tournamentId: TournamentId,
  playerId: PlayerId,
  seed: number | null,
): RecordDraft<'tournamentEntry'> => ({
  id: gen.ids.next(),
  ...stamps(gen),
  tournamentId,
  playerId,
  seed,
  withdrawnAt: null,
});

/** Valid record drafts with deterministic ids and times, for the store contract suite. */
export function contractFixtures() {
  const gen: Gen = { ids: new SequentialIds(), clock: new FakeClock() };
  return {
    playerId: (): PlayerId => brand(parsePlayerId, gen.ids.next()),
    leagueId: (): LeagueId => brand(parseLeagueId, gen.ids.next()),
    matchId: (): MatchId => brand(parseMatchId, gen.ids.next()),
    player: (displayName = 'Ann') => player(gen, displayName),
    league: () => league(gen),
    membership: (leagueId: LeagueId, playerId: PlayerId) => membership(gen, leagueId, playerId),
    match: (leagueId: LeagueId, pair: readonly [PlayerId, PlayerId], playedAt: number) =>
      match(gen, leagueId, pair, playedAt),
    tournamentId: (): TournamentId => brand(parseTournamentId, gen.ids.next()),
    tournament: (leagueId: LeagueId, by: PlayerId) => tournament(gen, leagueId, by),
    tournamentEntry: (tournamentId: TournamentId, playerId: PlayerId, seed: number | null = null) =>
      tournamentEntry(gen, tournamentId, playerId, seed),
    tournamentHistory: (tournamentId: TournamentId): RecordDraft<'tournamentHistory'> => ({
      id: tournamentId,
      ...stamps(gen),
    }),
    /** A match of `leagueId` linked to fixture `fixtureId` of `tournamentId`. */
    linkedMatch: (
      leagueId: LeagueId,
      pair: readonly [PlayerId, PlayerId],
      playedAt: number,
      link: { readonly tournamentId: TournamentId; readonly fixtureId: string },
    ): RecordDraft<'match'> => ({
      ...match(gen, leagueId, pair, playedAt),
      tournament: { tournamentId: link.tournamentId, fixtureId: link.fixtureId as FixtureId },
    }),
    matchEvent: (matchId: MatchId, seq: number, eventId = gen.ids.next()) =>
      matchEvent(gen, matchId, seq, eventId),
    standing: (leagueId: LeagueId, playerId: PlayerId, rating: number) =>
      standing(gen, leagueId, playerId, rating),
    entry: (leagueId: LeagueId, matchId: MatchId, playerId: PlayerId) =>
      entry(gen, leagueId, matchId, playerId),
  };
}

/** Asserts a successful commit. */
export function expectCommitted(result: Result<void, ConcurrentModification>): void {
  expect(result).toEqual({ ok: true, value: undefined });
}

/** The conflicts of a rejected commit (fails the test when the commit succeeded). */
export function conflictsOf(
  result: Result<void, ConcurrentModification>,
): ConcurrentModification['details']['conflicts'] {
  if (result.ok) throw new Error('expected CONCURRENT_MODIFICATION, the commit succeeded');
  expect(result.error.code).toBe('CONCURRENT_MODIFICATION');
  return result.error.details.conflicts;
}
