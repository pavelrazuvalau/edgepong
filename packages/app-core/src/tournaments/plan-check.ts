import type { TournamentPlan } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import {
  validatePlan,
  type StageId,
  type TournamentPlan as DomainPlan,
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
