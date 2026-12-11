import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openStory, overflowOf, storyIds, storyTrouble } from './catalog-page.js';
import { VIEWPORTS } from './viewports.js';

// WCAG 2.2 AA (spec §12).
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function axeViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return violations.map(
    (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}

// Stories that show an error state on purpose: React logs the error its boundary caught (and only that one).
const EXPECTED_ERRORS: Readonly<Record<string, RegExp>> = {
  'structure/error-boundary-storage': /^console error: StorageError: STORAGE_UNAVAILABLE\b/,
  'structure/error-boundary-other': /^console error: Error: match 0190 is not at its start\b/,
};

/** Every error the story raised that it does not expect, plus a note when an expected one is missing. */
function unexpectedTrouble(id: string, trouble: readonly string[]): string[] {
  const expected = EXPECTED_ERRORS[id];
  if (!expected) return [...trouble];
  const others = trouble.filter((t) => !expected.test(t));
  return trouble.some((t) => expected.test(t)) ? others : [...others, `missing: ${expected}`];
}

// One test per viewport runs every story, so its timeout grows with the number of stories.
const STORY_BASE_TIMEOUT_MS = 30_000;
const STORY_TIMEOUT_MS = 2_000;

// One test per viewport; every story is a step, and every check is soft so one run reports all failures. A story
// fails on any uncaught page error, console error or failed request, including those raised after it rendered.
// Snapshots are compared only in the pinned container (playwright.catalog.config.ts `ignoreSnapshots`);
// axe and overflow run everywhere.
for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.name} (${viewport.width}×${viewport.height})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('every story: snapshot, axe, no overflow, no errors', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const ids = await storyIds(page);
      test.setTimeout(STORY_BASE_TIMEOUT_MS + STORY_TIMEOUT_MS * ids.length);
      expect(ids.length, 'the catalog registers at least one story').toBeGreaterThan(0);
      expect(ids, 'every story expected to log an error exists').toEqual(
        expect.arrayContaining(Object.keys(EXPECTED_ERRORS)),
      );
      expect.soft(await axeViolations(page), 'axe on the catalog index').toEqual([]);

      for (const id of ids) {
        await test.step(id, async () => {
          await openStory(page, id);
          // `<group>/focus-*` stories show the keyboard focus ring: one Tab lands on the first tab stop.
          if (/\/focus-/.test(id)) await page.keyboard.press('Tab');
          await expect
            .soft(page, `snapshot of ${id}`)
            .toHaveScreenshot(`${id}--${viewport.name}.png`, { fullPage: true });
          expect.soft(await axeViolations(page), `axe on ${id}`).toEqual([]);
          expect
            .soft(await overflowOf(page), `no overflow in ${id}`)
            .toEqual({ pageOverflowPx: 0, overflowingElements: [] });
          expect
            .soft(unexpectedTrouble(id, storyTrouble(page)), `no unexpected errors in ${id}`)
            .toEqual([]);
        });
      }
    });
  });
}
