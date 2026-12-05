import { domainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type {
  AnyTournamentFormat,
  PlanInvalidReason,
  TournamentError,
  TournamentErrorDetails,
} from '../format.js';
import type { StageId } from '../ids.js';
import { tournamentFormats } from '../registry.js';

/** How entries move from a stage into the next one. */
export interface Advancement {
  readonly kind: 'top-per-group';
  readonly count: number;
}

export interface StagePlan {
  readonly stageId: StageId;
  readonly formatId: string;
  readonly config: unknown;
  /** Required on every stage but the last; forbidden on the last. */
  readonly advance?: Advancement;
}

export interface TournamentPlan {
  readonly stages: readonly StagePlan[];
}

/** A stage whose format is known and whose config that format accepted. */
export interface ValidStage {
  readonly stageId: StageId;
  readonly format: AnyTournamentFormat;
  readonly config: unknown;
  readonly advance?: Advancement;
}

type PlanInvalid = Exclude<TournamentErrorDetails['PLAN_INVALID'], { readonly reason: 'empty' }>;

const invalid = (details: PlanInvalid): Result<never, TournamentError> =>
  err(domainError('PLAN_INVALID', details));

/** `PLAN_INVALID` for a reason that carries nothing but the stage id. */
const refused = (
  stageId: StageId,
  reason: Exclude<PlanInvalidReason, 'empty' | 'stage-id' | 'config'>,
): Result<never, TournamentError> => invalid({ stageId, reason });

/**
 * Fixture ids start with `<stageId>-` and results are routed by that prefix, so no stage id
 * followed by `-` may start another (`a` and `a-g1` would share `a-g1-r1-m1`).
 */
const isIdPrefix = (id: StageId, other: StageId): boolean => other.startsWith(`${id}-`);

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
  if (advance === undefined) return isLast ? ok(null) : refused(stageId, 'advance-missing');
  const { advancement } = format;
  if (isLast) return refused(stageId, 'advance-on-last');
  if (advancement === undefined) return refused(stageId, 'advance-not-supported');
  if (!isAdvancement(advance)) return refused(stageId, 'advance-invalid');
  const accepted = advancement.accepts?.(config, advance.count) ?? true;
  return accepted ? ok(null) : refused(stageId, 'advance-count');
}

function validateStage(stage: StagePlan, isLast: boolean): Result<ValidStage, TournamentError> {
  const { stageId, advance } = stage;
  const format = tournamentFormats.get(stage.formatId);
  if (!format.ok) return refused(stageId, 'unknown-format');
  const config = format.value.validateConfig(stage.config);
  if (!config.ok) {
    const { error } = config;
    const field = error.code === 'CONFIG_INVALID' ? error.details.field : undefined;
    return invalid({ stageId, reason: 'config', ...(field === undefined ? {} : { field }) });
  }
  const checked = checkAdvance(stage, format.value, config.value, isLast);
  if (!checked.ok) return checked;
  const valid = { stageId, format: format.value, config: config.value };
  return ok(advance === undefined ? valid : { ...valid, advance: { ...advance } });
}

/**
 * Plan validation (spec §4.5): known formats, configs each format accepts, distinct stage ids
 * of which none, followed by `-`, starts another (`reason: 'stage-id'`, `conflictsWith` = the
 * earlier stage),
 * `advance` exactly on the stages before the last and only where the format has `advancement`,
 * with a count the format `accepts` (else `reason: 'advance-count'`).
 * Errors: `PLAN_INVALID` with `{ stageId, reason }` (`reason: 'empty'` alone for no stages;
 * a refused config adds the format's `field`).
 */
export function validatePlan(plan: TournamentPlan): Result<readonly ValidStage[], TournamentError> {
  if (plan.stages.length === 0)
    return err(domainError('PLAN_INVALID', { reason: 'empty' } as const));
  const seen = new Set<StageId>();
  const out: ValidStage[] = [];
  for (const [i, stage] of plan.stages.entries()) {
    const { stageId } = stage;
    if (seen.has(stageId)) return refused(stageId, 'duplicate-stage');
    const clash = [...seen].find((id) => isIdPrefix(id, stageId) || isIdPrefix(stageId, id));
    if (clash !== undefined) return invalid({ stageId, reason: 'stage-id', conflictsWith: clash });
    seen.add(stageId);
    const valid = validateStage(stage, i === plan.stages.length - 1);
    if (!valid.ok) return valid;
    out.push(valid.value);
  }
  return ok(out);
}
