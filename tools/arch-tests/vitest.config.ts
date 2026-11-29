import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@edgepong/config/vitest';

export default mergeConfig(
  baseVitestConfig,
  defineConfig({ test: { include: ['src/**/*.spec.ts'], testTimeout: 30_000 } }),
);
