import { expect, test } from '@playwright/test';
import { openStory } from './catalog-page.js';

// A story that does not render says why: the evidence the one unexplained container failure lacked.
test('openStory names the failed request when a story does not render', async ({ page }) => {
  await page.route('**/assets/*.js', (route) => route.abort('connectionreset'));
  const error = await openStory(page, 'game-chips/seven').then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(Error);
  const message = (error as Error).message;
  expect(message).toContain('game-chips/seven did not render');
  expect(message).toMatch(
    /failed requests and errors: .*\/assets\/catalog-[^ ]+\.js net::ERR_CONNECTION_RESET/,
  );
  expect(message).toContain('readyState complete');
});
