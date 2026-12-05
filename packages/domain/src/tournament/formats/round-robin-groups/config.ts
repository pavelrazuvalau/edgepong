import type { MatchRules } from '../../../scoring/index.js';
import { domainError } from '../../../shared/domain-error.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type { TournamentError } from '../../format.js';
import { validateStageRules } from '../../stage-rules.js';

export interface RoundRobinConfig {
  readonly groupCount?: number;
  readonly groupSize?: number;
  /** Entries per group that advance; drives the last-round pairing (Reg 3.7.5.5). */
  readonly qualifiersPerGroup: number;
  /**
   * Rules of every group match: results are validated against them; `gamesToWin` and
   * `pointsPerGame` give the tie-break credits of walkovers and retirements.
   */
  readonly rules: MatchRules;
}

const bad = (field: string): Result<never, TournamentError> =>
  err(domainError('CONFIG_INVALID', { field }));

const isInt = (v: unknown, min: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min;

/**
 * Exactly one of groupCount (>= 1) / groupSize (>= 2). A bad groupSize given alone is reported
 * as `groupSize`; anything else (both, neither, a bad groupCount) as `groupCount`.
 */
function groupSpec(
  raw: Record<string, unknown>,
): Pick<RoundRobinConfig, 'groupCount' | 'groupSize'> | null {
  const { groupCount, groupSize } = raw;
  if (groupCount !== undefined && groupSize === undefined && isInt(groupCount, 1)) {
    return { groupCount };
  }
  if (groupSize !== undefined && groupCount === undefined && isInt(groupSize, 2)) {
    return { groupSize };
  }
  return null;
}

export function validateRoundRobinConfig(
  input: unknown,
): Result<RoundRobinConfig, TournamentError> {
  if (typeof input !== 'object' || input === null) return bad('config');
  const raw = input as Record<string, unknown>;
  const spec = groupSpec(raw);
  if (spec === null) {
    return bad(
      raw.groupCount === undefined && raw.groupSize !== undefined ? 'groupSize' : 'groupCount',
    );
  }
  const { qualifiersPerGroup } = raw;
  if (!isInt(qualifiersPerGroup, 1)) return bad('qualifiersPerGroup');
  const rules = validateStageRules(raw.rules);
  if (!rules.ok) return rules;
  return ok({ ...spec, qualifiersPerGroup, rules: rules.value });
}
