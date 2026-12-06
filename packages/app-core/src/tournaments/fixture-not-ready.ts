import { appError, type AppCoreErrorOf, type FixtureStatus } from '../shared/app-core-error.js';

/**
 * `FIXTURE_NOT_READY` for fixture `fixtureId` of projected `status` (undefined: the draw has no such fixture,
 * `unknown-fixture`), else with `reason`: `not-pending` (start, record) or `no-match` (void, correct).
 */
export const fixtureNotReady = (
  fixtureId: string,
  status: FixtureStatus | undefined,
  reason: 'not-pending' | 'no-match',
): AppCoreErrorOf<'FIXTURE_NOT_READY'> =>
  status === undefined
    ? appError('FIXTURE_NOT_READY', { fixtureId, reason: 'unknown-fixture', status: 'unknown' })
    : appError('FIXTURE_NOT_READY', { fixtureId, reason, status });
