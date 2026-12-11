import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cspViolations, openStory, recordCspViolations } from './catalog-page.js';

// The match summary in a real browser WITH motion (no reduced-motion emulation) and real time: the story, the
// winner shot, the tap-to-skip, Confirm → saving → Elo → final, over the catalog's in-memory core. (The page clock
// is not installed: Motion starts WAAPI animations from the frame clock, and a faked clock leaves them stalled.)
// A skip is told from the natural end by time: the story runs ~1.8 s, the Elo beat ~1.4 s, and a skipped one
// must show its next step within SKIP_MS of the tap.
const SKIP_MS = 500;

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const styleCount = (page: Page) => page.evaluate(() => document.querySelectorAll('style').length);
const confirms = (page: Page) => page.locator('[data-confirms]').getAttribute('data-confirms');
const shownChips = (page: Page) => page.getByRole('list', { name: 'Games' }).getByRole('listitem');

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await recordCspViolations(page);
});

async function expectClean(page: Page, styles: number): Promise<void> {
  // let the entrance animations reach their last frame
  await page.waitForTimeout(600);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
  expect(await cspViolations(page)).toEqual([]);
  expect(await styleCount(page), 'no <style> element added').toBe(styles);
}

test('the story plays chip by chip, shoots over the net and ends on the decision', async ({
  page,
}) => {
  await openStory(page, 'summary/flow');
  const styles = await styleCount(page);
  await expect(shownChips(page)).toHaveCount(1);
  await expect(page.getByTestId('summary-score')).toHaveText(/1\s*:\s*0/);
  await expect(shownChips(page)).toHaveCount(2);
  await expect(page.getByTestId('summary-score')).toHaveText(/2\s*:\s*0/);
  // the shot: the net and the ball are drawn while the story runs, before the buttons
  await expect(page.getByTestId('shot-ball')).toBeAttached();
  await expect(page.getByRole('button', { name: 'Confirm result' })).toHaveCount(0);
  const confirm = page.getByRole('button', { name: 'Confirm result' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeFocused();
  await expect(page.getByTestId('winner-underline')).toHaveClass(/scale-x-100/);
  await expect(page.getByTestId('shot-ball')).toHaveCount(0);
  expect(await confirms(page)).toBe('0');
  await expectClean(page, styles);
});

test('a tap skips the story without confirming; Confirm → saving → Elo; a tap skips the Elo', async ({
  page,
}) => {
  await openStory(page, 'summary/flow');
  const styles = await styleCount(page);
  const stage = page.getByRole('region', { name: 'Match result' });
  await expect(shownChips(page)).toHaveCount(1);
  await stage.click({ position: { x: 8, y: 8 } });
  const confirm = page.getByRole('button', { name: 'Confirm result' });
  await expect(confirm).toBeVisible({ timeout: SKIP_MS });
  await expect(shownChips(page)).toHaveCount(2);
  expect(await confirms(page)).toBe('0');

  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible();
  const elo = page.getByRole('group', { name: 'Rating change' });
  await expect(elo).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  await stage.click({ position: { x: 8, y: 8 } });
  const again = page.getByRole('button', { name: 'Play again' });
  await expect(again).toBeVisible({ timeout: SKIP_MS });
  await expect(again).toBeFocused();
  await expect(elo).toContainText('1500 →');
  await expect(elo.getByRole('img', { name: /^up \d+$/ })).toBeVisible();
  await expect(elo.getByRole('img', { name: /^down \d+$/ })).toBeVisible();
  expect(await confirms(page)).toBe('1');
  await expectClean(page, styles);

  await again.click();
  await expect(page.locator('[data-done]')).toHaveAttribute('data-done', 'play-again');
});

test('a refused save keeps the decision: the error, Confirm and Back to scoring; no Elo', async ({
  page,
}) => {
  await openStory(page, 'summary/flow-fails');
  const styles = await styleCount(page);
  const confirm = page.getByRole('button', { name: 'Confirm result' });
  await confirm.click();
  await expect(page.getByRole('alert')).toHaveText(/The result was not saved/);
  await expect(confirm).toBeFocused();
  await expect(page.getByRole('button', { name: 'Back to scoring' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Rating change' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  expect(await confirms(page)).toBe('1');
  await expectClean(page, styles);
});
