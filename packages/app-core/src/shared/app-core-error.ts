import type { DomainErrorOf } from '@edgepong/domain';
import type { ResultProblem, ScoringErrorCode } from '@edgepong/domain/scoring';
import type { TournamentErrorCode, TournamentErrorDetails } from '@edgepong/domain/tournament';
import type { ZodError } from 'zod';
import type { RecordKind } from './records.js';

export interface ValidationIssue {
  /** Dot-joined path into the input (`''` for the input itself). */
  readonly path: string;
  /** The Zod issue code, e.g. `too_small`. */
  readonly issue: string;
}

/**
 * Why step `derived` of the import refused a record (spec 4b §6.3): an event log with a gap (`log-gap`); a live
 * match whose stored status or outcome is not the fold of its log (`fold-mismatch`), or whose log does not fold
 * (`log-not-started`, or the domain's `ScoringErrorCode`); an entry seed out of place (`seed-invalid`); a
 * tournament that does not project (the domain's `TournamentErrorCode`, or `invalid-record` for a record the
 * projection cannot use); a linked match on a fixture its tournament lacks (`fixture-unknown`), a second active
 * match on one fixture (`fixture-occupied`), or an active match not played by its fixture's sides (`wrong-sides`).
 */
export type ImportDerivedReason =
  | 'log-gap'
  | 'fold-mismatch'
  | 'log-not-started'
  | ScoringErrorCode
  | 'seed-invalid'
  | TournamentErrorCode
  | 'invalid-record'
  | 'fixture-unknown'
  | 'fixture-occupied'
  | 'wrong-sides';

/** A fixture's projected status, as `FIXTURE_NOT_READY` reports it. */
export type FixtureStatus = 'waiting' | 'ready' | 'bye' | 'done';

export interface RecordConflict {
  readonly kind: RecordKind;
  readonly id: string;
}

/**
 * The details of every code a use case can return (`undefined` = the code has no details). Ids are carried
 * as plain strings: they are echoed back, never trusted. Storage failures are thrown, not returned
 * (`StorageError`); the catalog's transport codes (`NOT_FOUND`, `BAD_REQUEST`, …) belong to the server.
 */
export type AppCoreErrorDetails = {
  readonly VALIDATION_FAILED: { readonly issues: readonly ValidationIssue[] };
  readonly PLAYER_NOT_FOUND: { readonly playerId: string };
  readonly LEAGUE_NOT_FOUND: { readonly leagueId: string };
  readonly MATCH_NOT_FOUND: { readonly matchId: string };
  readonly NOT_A_MEMBER: { readonly leagueId: string; readonly playerId: string };
  readonly ALREADY_A_MEMBER: { readonly leagueId: string; readonly playerId: string };
  readonly SAME_PLAYER: { readonly playerId: string };
  readonly MATCH_NOT_LIVE: { readonly matchId: string; readonly status: string };
  readonly MATCH_NOT_FINISHED: { readonly matchId: string; readonly status: string };
  readonly MATCH_DELETED: { readonly matchId: string };
  readonly RESULT_INVALID: { readonly game: number; readonly problem: ResultProblem };
  readonly RULES_INVALID: { readonly field: string };
  readonly RATING_PARAMS_INVALID: { readonly field: string };
  /** `atIndex` = index of the rejected event in the submitted batch. */
  readonly EVENT_REJECTED: { readonly reason: ScoringErrorCode; readonly atIndex: number };
  readonly CONFIRMATION_REQUIRED: undefined;
  readonly PROFILE_EXISTS: { readonly playerId: string };
  readonly CONCURRENT_MODIFICATION: { readonly conflicts: readonly RecordConflict[] };
  readonly TOURNAMENT_NOT_FOUND: { readonly tournamentId: string };
  readonly TOURNAMENT_NOT_DRAFT: {
    readonly tournamentId: string;
    readonly status: 'drawn' | 'cancelled';
  };
  readonly TOURNAMENT_NOT_DRAWN: {
    readonly tournamentId: string;
    readonly status: 'draft' | 'cancelled';
  };
  readonly TOURNAMENT_HAS_MATCHES: { readonly tournamentId: string; readonly matchCount: number };
  readonly ALREADY_ENTERED: { readonly tournamentId: string; readonly playerId: string };
  readonly NOT_ENTERED: { readonly tournamentId: string; readonly playerId: string };
  readonly ALREADY_WITHDRAWN: { readonly tournamentId: string; readonly playerId: string };
  /** The domain's own details (`validatePlan`), reused. */
  readonly PLAN_INVALID: TournamentErrorDetails['PLAN_INVALID'];
  readonly ENTRIES_INVALID: TournamentErrorDetails['ENTRIES_INVALID'];
  /**
   * Discriminated by `reason`, with the fixture's projected `status`: `unknown-fixture` (the draw has no such
   * fixture, `status: 'unknown'`); `not-pending` (start or record on a fixture that is waiting, a bye or done);
   * `side-out` (pending, but a side is out of the event — withdrawn or event-disqualified, TR-10 / TR-12 — while a
   * live match holds it: that side's `playerId`); `no-match` (void or correct on a fixture without a kept match).
   */
  readonly FIXTURE_NOT_READY:
    | { readonly fixtureId: string; readonly reason: 'unknown-fixture'; readonly status: 'unknown' }
    | {
        readonly fixtureId: string;
        readonly reason: 'not-pending' | 'no-match';
        readonly status: FixtureStatus;
      }
    | {
        readonly fixtureId: string;
        readonly reason: 'side-out';
        readonly status: 'ready';
        readonly playerId: string;
      };
  readonly FIXTURE_HAS_MATCH: { readonly fixtureId: string; readonly matchId: string };
  readonly MATCH_MANAGED_BY_TOURNAMENT: { readonly matchId: string; readonly tournamentId: string };
  readonly CORRECTION_AFFECTS_BRACKET: {
    readonly voided: readonly { readonly fixtureId: string; readonly matchId: string }[];
  };
  /**
   * `step`: the validation step of the import (spec 4b §6.3) that failed; `reason`: why, set by step `derived`
   * only (`ImportDerivedReason`).
   */
  readonly IMPORT_INVALID: {
    readonly step: 'envelope' | 'schema' | 'unique' | 'reference' | 'derived';
    readonly kind?: string;
    readonly id?: string;
    readonly path?: string;
    readonly reason?: ImportDerivedReason;
  };
  readonly IMPORT_VERSION_UNSUPPORTED: {
    readonly formatVersion: number;
    readonly supported: number;
  };
};

export type AppCoreErrorCode = keyof AppCoreErrorDetails;

/** An expected failure of a use case: one member per code, `details` typed per code. */
export type AppCoreError = DomainErrorOf<AppCoreErrorDetails>;

export type AppCoreErrorOf<C extends AppCoreErrorCode> = Extract<
  AppCoreError,
  { readonly code: C }
>;

type DetailsArg<C extends AppCoreErrorCode> = AppCoreErrorDetails[C] extends undefined
  ? []
  : [details: AppCoreErrorDetails[C]];

export function appError<C extends AppCoreErrorCode>(
  code: C,
  ...details: DetailsArg<C>
): AppCoreErrorOf<C> {
  const [d] = details;
  // One member of the union per code; TypeScript cannot pick it for a generic C.
  return (d === undefined ? { code } : { code, details: d }) as AppCoreErrorOf<C>;
}

/**
 * `VALIDATION_FAILED` with one issue per Zod issue (path and code only, never the offending value). A path holds
 * object keys and array indexes of the schema, so it carries no submitted text — except under a `z.record` (or a
 * `z.map`), whose keys are submitted data and would reach the issue path, and through it the log (07 §4). No
 * input schema uses one; adding one means masking those path segments here first (e.g. as `*`), with a test.
 */
export function fromZod(error: ZodError): AppCoreErrorOf<'VALIDATION_FAILED'> {
  const issues = error.issues.map((i) => ({ path: i.path.map(String).join('.'), issue: i.code }));
  return appError('VALIDATION_FAILED', { issues });
}
