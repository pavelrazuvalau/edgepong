import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@edgepong/config/vitest';
import viteConfig from './vite.config.js';

export default mergeConfig(
  mergeConfig(viteConfig, baseVitestConfig),
  defineConfig({
    // Deterministic regardless of the APP_VERSION env of the machine running the tests.
    define: { __APP_VERSION__: JSON.stringify('0.0.0+dev') },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.spec.{ts,tsx}'],
      setupFiles: ['./src/test-setup.ts'],
    },
  }),
);
