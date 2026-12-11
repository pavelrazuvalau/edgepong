import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@edgepong/config/vitest';

// Unit tests of the e2e tooling itself (reporters, the catalog viewport lists); the Playwright suites in tests/ run with `pnpm e2e`.
export default mergeConfig(
  baseVitestConfig,
  defineConfig({ test: { include: ['reporters/**/*.spec.ts', 'support/**/*.spec.ts'] } }),
);
