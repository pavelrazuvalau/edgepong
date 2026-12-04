import type { MatchOutcome, MatchRules } from '@edgepong/contracts';
import { err, ok, type Result } from '@edgepong/domain';
import { validateOutcome } from '@edgepong/domain/scoring';
import { appError, type AppCoreError } from '../shared/app-core-error.js';

/** The domain's `validateOutcome` as an `AppCoreError`: `RESULT_INVALID { game, problem }`. */
export function checkOutcome(
  rules: MatchRules,
  outcome: MatchOutcome,
): Result<MatchOutcome, AppCoreError> {
  const r = validateOutcome(rules, outcome);
  return r.ok ? ok(r.value) : err(appError('RESULT_INVALID', r.error.details));
}
