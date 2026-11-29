import { expect, test, type Page } from '@playwright/test';

const CSP_MESSAGE = /Content Security Policy|Trusted Type/i;

async function collectViolations(
  page: Page,
): Promise<{ violations: string[]; consoleMessages: string[] }> {
  const consoleMessages: string[] = [];
  page.on('console', (msg) => {
    if (CSP_MESSAGE.test(msg.text())) consoleMessages.push(msg.text());
  });
  const violations: string[] = [];
  await page.exposeFunction('__reportViolation', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      void (
        window as unknown as { __reportViolation: (v: string) => Promise<void> }
      ).__reportViolation(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return { violations, consoleMessages };
}

test('shell renders, service worker activates, no CSP or Trusted Types violations', async ({
  page,
  context,
  request,
}) => {
  // The version comes from the image under test (CI passes APP_VERSION as a build arg).
  const health = (await (await request.get('/healthz')).json()) as { version: string };
  expect(health.version).not.toBe('');
  expect(health.version).not.toBe('0.0.0+dev');
  const serverOk = new RegExp(`Server OK · ${health.version.replace(/[.+]/g, '\\$&')}`);

  const first = await collectViolations(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'EdgePong' })).toBeVisible();
  await expect(page.getByText(serverOk)).toBeVisible();

  const state = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const worker = reg.active;
    if (!worker) return 'none';
    if (worker.state !== 'activated') {
      await new Promise<void>((resolve) =>
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') resolve();
        }),
      );
    }
    return worker.state;
  });
  expect(state).toBe('activated');

  const second = await context.newPage();
  const next = await collectViolations(second);
  await second.goto('/');
  await expect(second.getByText(serverOk)).toBeVisible();

  expect(first.violations).toEqual([]);
  expect(first.consoleMessages).toEqual([]);
  expect(next.violations).toEqual([]);
  expect(next.consoleMessages).toEqual([]);
});

test('display route shows the scoreboard placeholder', async ({ page }) => {
  await page.goto('/display/table/7');
  await expect(page.getByText('Scoreboard — not connected')).toBeVisible();
});
