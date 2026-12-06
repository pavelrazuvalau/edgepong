import type { MatchRules } from '../../../scoring/index.js';
import { domainError } from '../../../shared/domain-error.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type { TournamentError } from '../../format.js';
import { validateStageRules } from '../../stage-rules.js';

export interface KnockoutConfig {
  /** Play a third-place match between the semi-final losers (TR-7). */
  readonly thirdPlace: boolean;
  /**
   * Rules of every knockout match: results are validated against them; `pointsPerGame` tells a
   * complete last game of a retirement from an unfinished one (standings games).
   */
  readonly rules: MatchRules;
}

const bad = (field: string): Result<never, TournamentError> =>
  err(domainError('CONFIG_INVALID', { field }));

export function validateKnockoutConfig(input: unknown): Result<KnockoutConfig, TournamentError> {
  if (typeof input !== 'object' || input === null) return bad('config');
  const { thirdPlace, rules } = input as Record<string, unknown>;
  if (typeof thirdPlace !== 'boolean') return bad('thirdPlace');
  const valid = validateStageRules(rules);
  if (!valid.ok) return valid;
  return ok({ thirdPlace, rules: valid.value });
}
