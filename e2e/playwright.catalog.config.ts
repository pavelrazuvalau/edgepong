import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env['CATALOG_PORT'] ?? 4178);
// Pixels depend on fonts and rendering, so snapshots are generated and compared only inside the pinned
// Playwright container (scripts/catalog-in-container.sh, CI job `catalog`). Elsewhere only the pixel comparison
// is skipped: axe, overflow and CSP checks still run and fail.
const inContainer = Boolean(process.env['CATALOG_IN_CONTAINER']);

// The component catalog (apps/web/catalog.html), built by `pnpm --filter @edgepong/web catalog:build` and served
// with the production security headers by catalog/serve.mjs. Not part of `turbo run test`.
export default defineConfig({
  testDir: './catalog',
  retries: 0,
  outputDir: 'test-results/catalog',
  reporter: [['html', { open: 'never', outputFolder: 'playwright-report/catalog' }], ['list']],
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  ignoreSnapshots: !inContainer,
  expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0 } },
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: { command: 'node catalog/serve.mjs', port: PORT },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
