import { defineConfig, devices } from '@playwright/test';

const browserHome = process.env['E2E_BROWSER_HOME'];
// On GitHub Actions the run also lands in the job summary, like the Vitest summaries of `check`.
const inGithubActions = process.env['GITHUB_ACTIONS'] === 'true';

// Needs the stack from infra/dev/compose.e2e.yml (https://localhost:8443); not part of `turbo run test`.
export default defineConfig({
  testDir: './tests',
  retries: 0,
  reporter: [
    ['html', { open: 'never' }],
    ['list'],
    ...(inGithubActions ? [['./reporters/step-summary.ts'] as const] : []),
  ],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'https://localhost:8443',
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Isolated NSS DB from scripts/trust-caddy-ca.sh; the service worker needs a trusted cert.
        launchOptions: browserHome ? { env: { ...process.env, HOME: browserHome } } : {},
      },
    },
  ],
});
