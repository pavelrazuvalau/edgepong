import { defineConfig, devices } from '@playwright/test';

const browserHome = process.env['E2E_BROWSER_HOME'];

// Needs the stack from infra/dev/compose.e2e.yml (https://localhost:8443); not part of `turbo run test`.
export default defineConfig({
  testDir: './tests',
  retries: 0,
  reporter: [['html', { open: 'never' }], ['list']],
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
