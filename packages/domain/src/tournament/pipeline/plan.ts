import { domainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type { AnyTournamentFormat, TournamentError } from '../format.js';
import type { StageId } from '../ids.js';
import { tournamentFormats } from '../registry.js';

/** How entries move from a stage into the next one. */
export interface Advancement {
  kind: 'top-per-group';
  count: number;
}

export interface StagePlan {
  stageId: StageId;
  formatId: string;
  config: unknown;
  /** Required on every stage but the last; forbidden on the last. */
  advance?: Advancement;
}

export interface TournamentPlan {
  stages: readonly StagePlan[];
}

/** A stage whose format is known and whose config that format accepted. */
export interface ValidStage {
  stageId: StageId;
  format: AnyTournamentFormat;
  config: unknown;
  advance?: Advancement;
}

export type PlanInvalidReason =
  | 'empty'
  | 'duplicate-stage'
  | 'unknown-format'
  | 'config'
  | 'advance-missing'
  | 'advance-not-supported'
  | 'advance-on-last'
  | 'advance-invalid'
  | 'advance-count';

const invalid = (
  stageId: StageId,
  reason: PlanInvalidReason,
  extra: Readonly<Record<string, string>> = {},
): Result<never, TournamentError> =>
  err(domainError('PLAN_INVALID', { stageId, reason, ...extra }));

const isAdvancement = (a: Advancement): boolean =>
  a.kind === 'top-per-group' && Number.isInteger(a.count) && a.count >= 1;

/**
 * `advance` must be on every stage but the last, valid, supported by the stage's format and, when
 * the format has `advancement.accepts`, a count the configured stage was scheduled for.
 */
function checkAdvance(
  stage: StagePlan,
  format: AnyTournamentFormat,
  config: unknown,
  isLast: boolean,
): Result<null, TournamentError> {
  const { stageId, advance } = stage;
  if (advance === undefined) return isLast ? ok(null) : invalid(stageId, 'advance-missing');
  const { advancement } = format;
  if (advancement === undefined) return invalid(stageId, 'advance-not-supported');
  if (isLast) return invalid(stageId, 'advance-on-last');
  if (!isAdvancement(advance)) return invalid(stageId, 'advance-invalid');
  const accepted = advancement.accepts?.(config, advance.count) ?? true;
  return accepted ? ok(null) : invalid(stageId, 'advance-count');
}

function validateStage(stage: StagePlan, isLast: boolean): Result<ValidStage, TournamentError> {
  const { stageId, advance } = stage;
  const format = tournamentFormats.get(stage.formatId);
  if (!format.ok) return invalid(stageId, 'unknown-format');
  const config = format.value.validateConfig(stage.config);
  if (!config.ok) {
    const field = config.error.details?.['field'];
    return invalid(stageId, 'config', typeof field === 'string' ? { field } : {});
  }
  const checked = checkAdvance(stage, format.value, config.value, isLast);
  if (!checked.ok) return checked;
  const valid = { stageId, format: format.value, config: config.value };
  return ok(advance === undefined ? valid : { ...valid, advance: { ...advance } });
}

/**
 * Plan validation (spec §4.5): known formats, configs each format accepts, distinct stage ids,
 * `advance` exactly on the stages before the last and only where the format has `advancement`,
 * with a count the format `accepts` (else `reason: 'advance-count'`).
 * Errors: `PLAN_INVALID` with `{ stageId, reason }` (`reason: 'empty'` alone for no stages;
 * a refused config adds the format's `field`).
 */
export function validatePlan(plan: TournamentPlan): Result<ValidStage[], TournamentError> {
  if (plan.stages.length === 0) return err(domainError('PLAN_INVALID', { reason: 'empty' }));
  const seen = new Set<StageId>();
  const out: ValidStage[] = [];
  for (const [i, stage] of plan.stages.entries()) {
    if (seen.has(stage.stageId)) return invalid(stage.stageId, 'duplicate-stage');
    seen.add(stage.stageId);
    const valid = validateStage(stage, i === plan.stages.length - 1);
    if (!valid.ok) return valid;
    out.push(valid.value);
  }
  return ok(out);
}
