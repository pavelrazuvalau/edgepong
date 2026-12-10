import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cspViolations, openStory, recordCspViolations } from './catalog-page.js';
import { VIEWPORTS } from './viewports.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

/** Counts <style> elements anywhere (head and body); the CSP forbids injected ones, so the count must not move. */
const styleCount = (page: Page) => page.evaluate(() => document.querySelectorAll('style').length);

async function expectAxeClean(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

for (const name of ['phone', 'desktop'] as const) {
  const viewport = VIEWPORTS.find((v) => v.name === name);
  if (!viewport) throw new Error(`no viewport ${name}`);

  test.describe(`overlays at ${name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await recordCspViolations(page);
    });

    test('sheet: opens modally, axe, CSP, no <style>, Escape closes, focus returns', async ({
      page,
    }) => {
      await openStory(page, 'overlays/sheet-short');
      const styles = await styleCount(page);
      const opener = page.getByRole('button', { name: 'Open sheet' });
      await opener.click();
      const sheet = page.getByRole('dialog', { name: 'Referee' });
      await expect(sheet).toBeVisible();
      await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
      await expect(page).toHaveScreenshot(`overlays/sheet-open--${name}.png`);
      await expectAxeClean(page);
      expect(await styleCount(page)).toBe(styles);
      expect(await cspViolations(page)).toEqual([]);

      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
      expect(await styleCount(page)).toBe(styles);
    });

    test('sheet: backdrop tap and the Close button close it', async ({ page }) => {
      await openStory(page, 'overlays/sheet-short');
      const opener = page.getByRole('button', { name: 'Open sheet' });
      const sheet = page.getByRole('dialog', { name: 'Referee' });
      await opener.click();
      await expect(sheet).toBeVisible();
      await page.mouse.click(viewport.width / 2, 5);
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();

      await opener.click();
      await page.getByRole('button', { name: 'Close' }).click();
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('sheet: long content scrolls inside, the page behind does not', async ({ page }) => {
      await openStory(page, 'overlays/sheet-long');
      await page.getByRole('button', { name: 'Open sheet' }).click();
      const sheet = page.getByRole('dialog', { name: 'Referee notes' });
      await expect(sheet).toBeVisible();
      const scroller = sheet.getByRole('region', { name: 'Referee notes' });
      const scrolls = await scroller.evaluate((el) => el.scrollHeight > el.clientHeight);
      expect(scrolls, 'the long content overflows the sheet panel').toBe(true);

      await scroller.hover();
      await page.mouse.wheel(0, 3000);
      await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      // wheel over the backdrop must not scroll the page either
      await page.mouse.move(viewport.width / 2, 5);
      await page.mouse.wheel(0, 3000);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page).toHaveScreenshot(`overlays/sheet-long-open--${name}.png`);
    });

    test('sheet: dragging the handle down past 30% closes it, a short drag springs back', async ({
      page,
    }) => {
      await openStory(page, 'overlays/sheet-short');
      const opener = page.getByRole('button', { name: 'Open sheet' });
      const sheet = page.getByRole('dialog', { name: 'Referee' });
      await opener.click();
      const handle = page.getByTestId('sheet-handle');
      const box = await handle.boundingBox();
      const panel = await page.getByTestId('sheet-panel').boundingBox();
      if (!box || !panel) throw new Error('sheet not laid out');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;

      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + panel.height * 0.1, { steps: 4 });
      await page.mouse.up();
      await expect(sheet).toBeVisible();
      await expect.poll(async () => (await handle.boundingBox())?.y).toBeCloseTo(box.y, 0);

      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + panel.height * 0.5, { steps: 4 });
      await page.mouse.up();
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('dialog: axe, CSP, no <style>, Escape closes, focus returns', async ({ page }) => {
      await openStory(page, 'overlays/dialog');
      const styles = await styleCount(page);
      const opener = page.getByRole('button', { name: 'Open dialog' });
      await opener.click();
      const dialog = page.getByRole('dialog', { name: 'Discard this match?' });
      await expect(dialog).toBeVisible();
      await expect(page.getByRole('button', { name: 'Keep scoring' })).toBeFocused();
      await expect(page).toHaveScreenshot(`overlays/dialog-open--${name}.png`);
      await expectAxeClean(page);
      expect(await styleCount(page)).toBe(styles);
      expect(await cspViolations(page)).toEqual([]);

      // the page behind is inert: Tab moves within the dialog and never reaches the opener
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Discard' })).toBeFocused();
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Tab');
        await expect(opener).not.toBeFocused();
      }

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('popover: opens under the anchor, axe, CSP, no <style>, Escape closes, focus returns', async ({
      page,
    }) => {
      await openStory(page, 'overlays/popover');
      const styles = await styleCount(page);
      const anchor = page.getByRole('button', { name: 'What is the rating?' });
      await anchor.click();
      const popover = page.getByRole('dialog', { name: 'About the rating' });
      await expect(popover).toBeVisible();
      const [a, p] = [await anchor.boundingBox(), await popover.boundingBox()];
      if (!a || !p) throw new Error('not laid out');
      expect(p.y).toBeGreaterThanOrEqual(a.y + a.height);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + p.width).toBeLessThanOrEqual(viewport.width);
      await expect(page).toHaveScreenshot(`overlays/popover-open--${name}.png`);
      await expectAxeClean(page);
      expect(await styleCount(page)).toBe(styles);
      expect(await cspViolations(page)).toEqual([]);

      await page.keyboard.press('Escape');
      await expect(popover).toBeHidden();
      await expect(anchor).toBeFocused();
    });
  });

  // Full motion (no reducedMotion emulation): the slide-out runs and the dialog closes from onExitComplete.
  test.describe(`sheet with full motion at ${name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('Escape animates out, the sheet becomes hidden and focus returns', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await openStory(page, 'overlays/sheet-short');
      const opener = page.getByRole('button', { name: 'Open sheet' });
      const sheet = page.getByRole('dialog', { name: 'Referee' });
      await opener.click();
      await expect(sheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
      expect(await page.evaluate(() => document.querySelector('dialog')?.open)).toBe(false);
    });
  });
}
