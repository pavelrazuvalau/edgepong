import type { DomainErrorOf } from '@edgepong/domain';
import type { ResultProblem, ScoringErrorCode } from '@edgepong/domain/scoring';
import type { ZodError } from 'zod';
import type { RecordKind } from './records.js';

export interface ValidationIssue {
  /** Dot-joined path into the input (`''` for the input itself). */
  readonly path: string;
  /** The Zod issue code, e.g. `too_small`. */
  readonly issue: string;
}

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

/** `VALIDATION_FAILED` with one issue per Zod issue (path and code only, never the offending value). */
export function fromZod(error: ZodError): AppCoreErrorOf<'VALIDATION_FAILED'> {
  const issues = error.issues.map((i) => ({ path: i.path.map(String).join('.'), issue: i.code }));
  return appError('VALIDATION_FAILED', { issues });
}
