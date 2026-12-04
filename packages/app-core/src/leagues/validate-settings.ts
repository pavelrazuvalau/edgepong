import { err, ok, type Result } from '@edgepong/domain';
import { eloCalculator } from '@edgepong/domain/rating';
import { scoringPresets, validateRules } from '@edgepong/domain/scoring';
import type { EloParams, MatchRules } from '@edgepong/contracts';
import { appError, type AppCoreError } from '../shared/app-core-error.js';

/** The field a domain error names (`details.field`), or `fallback` when it names none. */
const fieldOf = (
  e: { readonly details?: Readonly<Record<string, string | number | boolean>> },
  fallback: string,
) => String(e.details?.['field'] ?? fallback);

/** `validateRules` as an `AppCoreError`: `RULES_INVALID { field }`. */
export function checkRules(input: unknown): Result<MatchRules, AppCoreError> {
  const r = validateRules(input);
  return r.ok ? ok(r.value) : err(appError('RULES_INVALID', { field: fieldOf(r.error, 'rules') }));
}

/** The Elo calculator's `validateParams` as an `AppCoreError`: `RATING_PARAMS_INVALID { field }`. */
export function checkEloParams(input: unknown): Result<EloParams, AppCoreError> {
  const r = eloCalculator.validateParams(input);
  return r.ok
    ? ok(r.value)
    : err(appError('RATING_PARAMS_INVALID', { field: fieldOf(r.error, 'params') }));
}

/** The league default when none is given: ITTF 11-point, best of five. */
export function defaultLeagueRules(): MatchRules {
  const preset = scoringPresets.get('ittf-11');
  if (!preset.ok) throw new TypeError('scoring preset ittf-11 is not registered');
  return preset.value.rules(3);
}
