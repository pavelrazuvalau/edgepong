import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cspViolations, openStory, overflowOf, recordCspViolations } from './catalog-page.js';
import { VIEWPORTS } from './viewports.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

/** Counts <style> elements anywhere; the CSP forbids injected ones, so the count must not move. */
const styleCount = (page: Page) => page.evaluate(() => document.querySelectorAll('style').length);

async function expectClean(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  expect(await overflowOf(page)).toEqual({ pageOverflowPx: 0, overflowingElements: [] });
  expect(await cspViolations(page)).toEqual([]);
}

/** The accessible name of the focused element (aria-label, else its text). */
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
  });

const viewport = (name: string) => {
  const v = VIEWPORTS.find((x) => x.name === name);
  if (!v) throw new Error(`no viewport ${name}`);
  return { width: v.width, height: v.height };
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCspViolations(page);
});

for (const name of ['phone-s', 'phone', 'phone-land'] as const) {
  test.describe(`scorer at ${name}`, () => {
    test.use({ viewport: viewport(name) });

    test('focus order: the halves, then Undo, Referee, Edit', async ({ page }) => {
      await openStory(page, 'scorer/fresh');
      const order: string[] = [];
      for (let i = 0; i < 5; i += 1) {
        await page.keyboard.press('Tab');
        order.push(await focusedName(page));
      }
      expect(order).toEqual(['Point to Anna', 'Point to Boris', '↶Undo', 'Referee', 'Edit']);
    });

    test('referee sheet: opens with cards and marks; axe, overflow, CSP; Escape returns focus', async ({
      page,
    }) => {
      await openStory(page, 'scorer/referee-cards');
      const styles = await styleCount(page);
      const opener = page.getByRole('button', { name: 'Referee' });
      await opener.click();
      const sheet = page.getByRole('dialog', { name: 'Referee' });
      await expect(sheet).toBeVisible();
      const anna = sheet.getByRole('region', { name: 'Anna' });
      await expect(anna.getByRole('button', { name: 'Yellow-red' })).toBeVisible();
      await expect(anna.getByText('Yellow-red card')).toBeVisible();
      await expect(
        sheet.getByRole('region', { name: 'Boris' }).getByRole('button', { name: 'Timeout' }),
      ).toBeDisabled();
      await expect(page).toHaveScreenshot(`scorer/referee-open--${name}.png`);
      await expectClean(page);
      expect(await styleCount(page)).toBe(styles);

      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('edit form: opens, refuses a lower score with the undo message', async ({ page }) => {
      await openStory(page, 'scorer/ten-all');
      await page.getByRole('button', { name: 'Edit' }).click();
      const sheet = page.getByRole('dialog', { name: 'Edit score' });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('list', { name: 'Finished games' })).toContainText('11 : 7');
      await sheet
        .getByRole('group', { name: 'Anna', exact: true })
        .getByRole('button', { name: 'Decrease' })
        .click();
      await sheet.getByRole('button', { name: 'Apply score' }).click();
      await expect(sheet.getByRole('alert')).toHaveText('Use undo to remove points');
      await expect(page).toHaveScreenshot(`scorer/edit-open--${name}.png`);
      await expectClean(page);
    });

    test('game end: the court is inert under the card; Next game returns focus to the halves', async ({
      page,
    }) => {
      await openStory(page, 'scorer/game-end');
      const next = page.getByRole('button', { name: 'Next game' });
      await expect(next).toBeFocused();
      await page.keyboard.press('Tab');
      expect(await focusedName(page)).not.toMatch(/^Point to/);
      await next.click();
      await expect(page.getByRole('button', { name: 'Point to Boris' })).toBeFocused();
      await expectClean(page);
    });
  });
}

test.describe('scorer referee rules at phone', () => {
  test.use({ viewport: viewport('phone') });
  const halves = (page: Page) =>
    page
      .getByRole('button', { name: /^Point to/ })
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));

  test('Swap ends (Law 2.14.2) swaps the halves; Undo swaps them back', async ({ page }) => {
    await openStory(page, 'scorer/referee-cards');
    expect(await halves(page)).toEqual(['Point to Anna', 'Point to Boris']);
    await page.getByRole('button', { name: 'Referee' }).click();
    await page
      .getByRole('dialog', { name: 'Referee' })
      .getByRole('button', { name: 'Swap ends' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Referee' })).toBeHidden();
    await expect.poll(() => halves(page)).toEqual(['Point to Boris', 'Point to Anna']);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => halves(page)).toEqual(['Point to Anna', 'Point to Boris']);
    await expectClean(page);
  });

  test('after a red card End match defaults to Disqualified, the opponent winning; no Walkover', async ({
    page,
  }) => {
    await openStory(page, 'scorer/red-card');
    await page.getByRole('button', { name: 'Referee' }).click();
    await page.getByRole('button', { name: 'Retired / walkover…' }).click();
    const dialog = page.getByRole('dialog', { name: 'End the match' });
    await expect(dialog.getByRole('radio', { name: 'Disqualified' })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: 'Anna' })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: 'Walkover' })).toHaveCount(0);
    await expectClean(page);
  });
});

for (const name of ['tablet', 'desktop'] as const) {
  test.describe(`scorer at ${name} (remote layout)`, () => {
    test.use({ viewport: viewport(name) });

    test('the referee is a permanent column, no Referee button; axe, overflow, CSP', async ({
      page,
    }) => {
      await openStory(page, 'scorer/referee-cards');
      const column = page.getByRole('complementary', { name: 'Referee' });
      await expect(column).toBeVisible();
      await expect(page.getByRole('button', { name: 'Referee' })).toHaveCount(0);
      await expect(
        column.getByRole('region', { name: 'Anna' }).getByRole('button', { name: 'Yellow-red' }),
      ).toBeVisible();
      await expectClean(page);
    });

    test('Server is… opens a dialog over the column', async ({ page }) => {
      await openStory(page, 'scorer/referee-cards');
      await page.getByRole('button', { name: 'Server is…' }).click();
      const dialog = page.getByRole('dialog', { name: 'Who serves next?' });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveScreenshot(`scorer/server-dialog--${name}.png`);
      await expectClean(page);
      await dialog.getByRole('button', { name: 'Boris' }).click();
      await expect(dialog).toBeHidden();
    });
  });
}

/** The top edges of the matching parts of the two halves: names (`[title]` that are not card marks) and score digits. */
async function halfRows(page: Page): Promise<{ names: number[]; scores: number[] }> {
  const tops = (selector: string) =>
    page
      .locator(`button[aria-label^="Point to"] ${selector}`)
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  return { names: await tops('[title]:not([role="img"])'), scores: await tops('.tabular-nums') };
}

/** Left and right edges of an element found by test id. */
const edges = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right };
  });

for (const name of ['phone', 'phone-land', 'tv'] as const) {
  test.describe(`court rows and games chip at ${name}`, () => {
    test.use({ viewport: viewport(name) });

    test('a card on one side does not lift that half: names and scores stay on one level', async ({
      page,
    }) => {
      await openStory(page, 'scorer/long-names');
      const { names, scores } = await halfRows(page);
      expect(names).toHaveLength(2);
      expect(scores).toHaveLength(2);
      expect(Math.abs((names[0] ?? 0) - (names[1] ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((scores[0] ?? 0) - (scores[1] ?? 0))).toBeLessThanOrEqual(1);
    });

    test('the games chip meets at the net: the net line is its divider', async ({ page }) => {
      await openStory(page, 'scorer/ten-all');
      const left = await edges(page, 'games-left');
      const right = await edges(page, 'games-right');
      const net = await edges(page, 'net');
      expect(Math.abs(left.right - right.left)).toBeLessThanOrEqual(0.5);
      expect(Math.abs((net.left + net.right) / 2 - right.left)).toBeLessThanOrEqual(0.5);
    });
  });
}

/** Both names and both scores are found and stand on one level. */
async function expectLevel(page: Page) {
  const { names, scores } = await halfRows(page);
  expect(names).toHaveLength(2);
  expect(scores).toHaveLength(2);
  const [nameL = NaN, nameR = NaN] = names;
  const [scoreL = NaN, scoreR = NaN] = scores;
  expect(Math.abs(nameL - nameR)).toBeLessThanOrEqual(1);
  expect(Math.abs(scoreL - scoreR)).toBeLessThanOrEqual(1);
}

type Box = { left: number; right: number; top: number; bottom: number };

/** Boxes of the games chip and of every card mark on the court, with the half each mark sits in. */
const markBoxes = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const halves = [...document.querySelectorAll('button[aria-label^="Point to"]')];
    const marks = halves.flatMap((half) =>
      [...half.querySelectorAll('[role="img"]')].map((mark) => ({
        mark: box(mark),
        half: box(half),
      })),
    );
    const chip = [...document.querySelectorAll('[data-testid^="games-"]')].map(box);
    return { marks, chip };
  });

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

for (const name of ['phone-s', 'phone-land'] as const) {
  test.describe(`court with two marks on one side at ${name}`, () => {
    test.use({ viewport: viewport(name) });

    test('names and scores stay level; the marks fit their half and clear the games chip', async ({
      page,
    }) => {
      await openStory(page, 'scorer/referee-cards');
      await expectLevel(page);
      const { marks, chip } = await markBoxes(page);
      expect(marks).toHaveLength(3); // Anna: yellow, yellow-red; Boris: timeout
      expect(chip).toHaveLength(2);
      for (const { mark, half } of marks) {
        expect(mark.left).toBeGreaterThanOrEqual(half.left);
        expect(mark.right).toBeLessThanOrEqual(half.right);
        for (const c of chip) expect(overlaps(mark, c)).toBe(false);
      }
    });
  });
}

for (const name of ['phone-s', 'phone-land', 'tv'] as const) {
  test.describe(`court with every mark on one side at ${name}`, () => {
    test.use({ viewport: viewport(name) });

    test('all five marks fit their half, clear the chip, and the halves stay level', async ({
      page,
    }) => {
      await openStory(page, 'scorer/all-marks');
      await expectLevel(page);
      const { marks, chip } = await markBoxes(page);
      expect(marks).toHaveLength(5);
      for (const { mark, half } of marks) {
        expect(mark.left).toBeGreaterThanOrEqual(half.left);
        expect(mark.right).toBeLessThanOrEqual(half.right);
        expect(mark.bottom).toBeLessThanOrEqual(half.bottom);
        for (const c of chip) expect(overlaps(mark, c)).toBe(false);
      }
    });
  });
}
