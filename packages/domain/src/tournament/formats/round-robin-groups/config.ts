import type { GamesToWin, PointsPerGame } from '../../../scoring/index.js';
import { domainError } from '../../../shared/domain-error.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type { TournamentError } from '../../format.js';

export interface RoundRobinConfig {
  groupCount?: number;
  groupSize?: number;
  qualifiersPerGroup: number;
  gamesToWin: GamesToWin;
  /** Judges whether the last game of a retirement was complete (tie-break credits). */
  pointsPerGame: PointsPerGame;
}

const bad = (field: string): Result<never, TournamentError> =>
  err(domainError('CONFIG_INVALID', { field }));

const isInt = (v: unknown, min: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min;

const isGamesToWin = (v: unknown): v is GamesToWin => v === 1 || v === 2 || v === 3 || v === 4;
const isPointsPerGame = (v: unknown): v is PointsPerGame => v === 11 || v === 21;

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
  const { qualifiersPerGroup, gamesToWin, pointsPerGame } = raw;
  if (!isInt(qualifiersPerGroup, 1)) return bad('qualifiersPerGroup');
  if (!isGamesToWin(gamesToWin)) return bad('gamesToWin');
  if (!isPointsPerGame(pointsPerGame)) return bad('pointsPerGame');
  return ok({ ...spec, qualifiersPerGroup, gamesToWin, pointsPerGame });
}
