import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@edgepong/config/vitest';

export default mergeConfig(
  baseVitestConfig,
  defineConfig({
    test: {
      include: ['src/**/*.spec.ts'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        // `src/testing/` counts only for the in-memory store and the test doubles the testing entry ships; the
        // fixtures, journeys, oracles, random commands and contract suites are tests, measured by running them.
        exclude: [
          'src/**/*.spec.ts',
          'src/**/*.bench.ts',
          'src/testing/!(in-memory-store|apply-changes|index-keys|fake-clock|sequential-ids|recording-logger|index).ts',
        ],
        thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
      },
    },
  }),
);
