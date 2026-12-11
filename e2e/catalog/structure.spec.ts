import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cspViolations, openStory, overflowOf, recordCspViolations } from './catalog-page.js';
import { VIEWPORTS } from './viewports.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const STORY = 'structure/top-bar';
// Closed popovers are display:none and so absent from the role tree: only the open menu matches "League".
// The story stacks bars with 1, 3 and 12 leagues: the first switcher button is the 3-league bar, the second 12.
const SWITCHERS = [
  { leagues: 3, index: 0 },
  { leagues: 12, index: 1 },
] as const;

const trigger = (page: Page, index: number) =>
  page.getByRole('button', { name: /^Switch league/ }).nth(index);

for (const name of ['phone', 'desktop'] as const) {
  const viewport = VIEWPORTS.find((v) => v.name === name);
  if (!viewport) throw new Error(`no viewport ${name}`);
  test.describe(`league switcher open at ${name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const { leagues, index } of SWITCHERS) {
      test(`${leagues} leagues: axe, overflow, CSP, snapshot`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await recordCspViolations(page);
        await openStory(page, STORY);
        await trigger(page, index).click();
        const menu = page.getByRole('group', { name: 'League' });
        await expect(menu).toBeVisible();

        await expect(page).toHaveScreenshot(`${STORY}-open-${leagues}--${name}.png`, {
          fullPage: true,
        });
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
        expect(await overflowOf(page)).toEqual({ pageOverflowPx: 0, overflowingElements: [] });
        expect(await cspViolations(page)).toEqual([]);
      });
    }

    test('Escape closes the menu and focus returns to the trigger', async ({ page }) => {
      await openStory(page, STORY);
      const button = trigger(page, 0);
      await button.click();
      await expect(page.getByRole('group', { name: 'League' }).first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('group', { name: 'League' }).first()).toBeHidden();
      await expect(button).toBeFocused();
    });

    test('typing in the 12-league search filters the items', async ({ page }) => {
      await openStory(page, STORY);
      await trigger(page, 1).click();
      const menu = page.getByRole('group', { name: 'League' });
      await expect(menu.getByRole('listitem')).toHaveCount(12);
      await menu.getByRole('searchbox').fill('league 11');
      await expect(menu.getByRole('listitem')).toHaveCount(1);
      await expect(menu.getByRole('button', { name: 'Tuesday league 11' })).toBeVisible();
    });
  });
}
