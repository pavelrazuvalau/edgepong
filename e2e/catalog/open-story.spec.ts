import { expect, test } from '@playwright/test';
import { openStory, storyTrouble } from './catalog-page.js';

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

// A story that renders and then throws or logs an error is not a pass: the sweep asserts on what openStory saw.
test('storyTrouble reports a page error and a console error raised after the story renders', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.addEventListener('load', () => {
      setTimeout(() => {
        console.error('late console error');
        reportError(new Error('late page error'));
      }, 0);
    });
  });
  await openStory(page, 'game-chips/seven');
  await expect
    .poll(() => storyTrouble(page))
    .toEqual(['console error: late console error', 'page error: late page error']);
});

test('storyTrouble starts empty for each story', async ({ page }) => {
  await openStory(page, 'game-chips/seven');
  await page.evaluate(() => console.error('left over from the previous story'));
  await expect.poll(() => storyTrouble(page)).toHaveLength(1);
  await openStory(page, 'game-chips/seven');
  expect(storyTrouble(page)).toEqual([]);
});
