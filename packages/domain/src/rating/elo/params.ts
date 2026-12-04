import { domainError, type DomainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type { RatingErrorCode } from '../calculator.js';

export interface EloParams {
  readonly initialRating: number;
  readonly provisionalK: number;
  readonly provisionalMatches: number;
  readonly k: number;
}

export const DEFAULT_ELO_PARAMS: EloParams = {
  initialRating: 1500,
  provisionalK: 40,
  provisionalMatches: 10,
  k: 20,
};

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const invalid = (field: string): Result<never, DomainError<RatingErrorCode>> =>
  err(domainError('RATING_PARAMS_INVALID', { field }));

/** Checks fields in declaration order, reports the first bad one, returns a fresh object. */
export function validateEloParams(input: unknown): Result<EloParams, DomainError<RatingErrorCode>> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return invalid('params');
  }
  const initialRating: unknown = Reflect.get(input, 'initialRating');
  const provisionalK: unknown = Reflect.get(input, 'provisionalK');
  const provisionalMatches: unknown = Reflect.get(input, 'provisionalMatches');
  const k: unknown = Reflect.get(input, 'k');
  if (!inRange(initialRating, 100, 3000)) return invalid('initialRating');
  if (!inRange(provisionalK, 1, 100)) return invalid('provisionalK');
  if (!inRange(provisionalMatches, 0, 100)) return invalid('provisionalMatches');
  if (!inRange(k, 1, 100)) return invalid('k');
  return ok({ initialRating, provisionalK, provisionalMatches, k });
}
