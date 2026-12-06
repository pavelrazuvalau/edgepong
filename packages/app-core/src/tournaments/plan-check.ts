import type { TournamentPlan } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import {
  projectTournament,
  validatePlan,
  type SeededEntry,
  type StageId,
  type TournamentPlan as DomainPlan,
  type TournamentProjection,
} from '@edgepong/domain/tournament';
import { appError, type AppCoreError } from '../shared/app-core-error.js';

/**
 * The contract plan as the domain types it (`contracts-compat.spec.ts` proves these are the only differences): the
 * contract checked each stage id's shape, the domain brands it `StageId`; Zod's optional `advance` may be present
 * as `undefined`, the domain's is absent then.
 */
export const toDomainPlan = (plan: TournamentPlan): DomainPlan => ({
  stages: plan.stages.map(({ stageId, formatId, config, advance }) => ({
    stageId: stageId as StageId,
    formatId,
    config,
    ...(advance === undefined ? {} : { advance }),
  })),
});

/**
 * Judges a plan with the domain (`validatePlan`: known formats, configs the formats accept, advancement): the
 * plan as given, or `PLAN_INVALID` with the domain's details. The plan is stored as given, never normalized.
 */
export function checkPlan(plan: TournamentPlan): Result<TournamentPlan, AppCoreError> {
  const valid = validatePlan(toDomainPlan(plan));
  if (valid.ok) return ok(plan);
  const { error } = valid;
  if (error.code === 'PLAN_INVALID') return err(appError('PLAN_INVALID', error.details));
  // `validatePlan` returns PLAN_INVALID only; any other code is a domain contract break, not a user error.
  throw new Error(`validatePlan returned ${error.code}`);
}

/**
 * Judges a drawn field against the plan (spec 4b §5.1): the projection of the draw alone must initialize, so a
 * field the plan cannot take surfaces at the draw — `ENTRIES_INVALID` (e.g. too few for the groups) or, for a
 * stage config the field does not fit (round-robin `qualifiersPerGroup` not below the smallest group),
 * `PLAN_INVALID { reason: 'config' }`, both with the domain's `stageId`. Returns that projection.
 */
export function checkDraw(
  plan: TournamentPlan,
  entries: readonly SeededEntry[],
  seed: string,
): Result<TournamentProjection, AppCoreError> {
  const projected = projectTournament({ plan: toDomainPlan(plan), entries, seed, results: [] });
  if (projected.ok) return projected;
  const { error } = projected;
  if (error.code === 'ENTRIES_INVALID') return err(appError('ENTRIES_INVALID', error.details));
  if (error.code === 'PLAN_INVALID') return err(appError('PLAN_INVALID', error.details));
  if (error.code === 'CONFIG_INVALID' && error.details.stageId !== undefined) {
    const { stageId, field } = error.details;
    return err(appError('PLAN_INVALID', { stageId, reason: 'config', field }));
  }
  // With no results the pipeline fails only in its plan or a format's initialize (with the stage): else a break.
  throw new Error(`projectTournament returned ${error.code} for a draw`);
}
