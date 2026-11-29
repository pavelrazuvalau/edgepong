import type { CheckResult, ReadyResponse } from '@edgepong/contracts';

export interface ReadinessCheck {
  readonly name: keyof ReadyResponse['checks'];
  run(): Promise<CheckResult>;
}

/** Multi-provider token: the list of checks `/readyz` runs (overridable in tests). */
export const READINESS_CHECKS: unique symbol = Symbol('READINESS_CHECKS');
