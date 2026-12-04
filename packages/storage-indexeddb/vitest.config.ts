import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@edgepong/config/vitest';

export default mergeConfig(
  baseVitestConfig,
  defineConfig({
    test: {
      include: ['src/**/*.spec.ts'],
      setupFiles: ['vitest.setup.ts'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        exclude: ['src/**/*.spec.ts', 'src/**/*.bench.ts'],
        thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
      },
    },
  }),
);
