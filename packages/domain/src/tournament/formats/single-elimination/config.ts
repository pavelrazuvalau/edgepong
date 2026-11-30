import type { PointsPerGame } from '../../../scoring/index.js';
import { domainError } from '../../../shared/domain-error.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type { TournamentError } from '../../format.js';

export interface KnockoutConfig {
  /** Play a third-place match between the semi-final losers (TR-7). */
  thirdPlace: boolean;
  /** Judges whether the last game of a retirement was complete (standings games). */
  pointsPerGame: PointsPerGame;
}

const bad = (field: string): Result<never, TournamentError> =>
  err(domainError('CONFIG_INVALID', { field }));

export function validateKnockoutConfig(input: unknown): Result<KnockoutConfig, TournamentError> {
  if (typeof input !== 'object' || input === null) return bad('config');
  const { thirdPlace, pointsPerGame } = input as Record<string, unknown>;
  if (typeof thirdPlace !== 'boolean') return bad('thirdPlace');
  if (pointsPerGame !== 11 && pointsPerGame !== 21) return bad('pointsPerGame');
  return ok({ thirdPlace, pointsPerGame });
}
