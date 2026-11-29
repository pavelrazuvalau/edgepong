import swc from 'unplugin-swc';
import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@edgepong/config/vitest';

export default mergeConfig(
  baseVitestConfig,
  defineConfig({
    plugins: [swc.vite()],
    test: { include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'], testTimeout: 15_000 },
  }),
);
