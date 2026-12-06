import { err, ok, type Result } from '@edgepong/domain';
import { appError, type AppCoreError } from '../shared/app-core-error.js';

/**
 * `endsOn ≥ startsOn` when both are set (spec 4b §4.1; calendar days compare as text). Else `VALIDATION_FAILED`
 * on `path`: the field the caller changed (on an update that moves one date, the other is the stored one).
 */
export function checkDateOrder(
  startsOn: string | null,
  endsOn: string | null,
  path: 'startsOn' | 'endsOn',
): Result<null, AppCoreError> {
  return startsOn !== null && endsOn !== null && endsOn < startsOn
    ? err(appError('VALIDATION_FAILED', { issues: [{ path, issue: 'custom' }] }))
    : ok(null);
}
