import { readdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cspViolations, recordCspViolations } from './catalog-page.js';

const STORIES = new URL('../../apps/web/src/catalog/stories/', import.meta.url);

// The groups in navigation order (apps/web/src/catalog/model/groups.ts); each is a folder of `<item>.stories.tsx`.
const GROUPS = [
  { slug: 'foundations', title: 'Foundations' },
  { slug: 'controls', title: 'Controls' },
  { slug: 'structure', title: 'Structure' },
  { slug: 'overlays', title: 'Overlays' },
  { slug: 'table', title: 'Table' },
  { slug: 'screens', title: 'Screens' },
  { slug: 'flows', title: 'Flows' },
] as const;

const itemSlugs = (group: string): string[] =>
  readdirSync(new URL(`${group}/`, STORIES))
    .filter((f) => f.endsWith('.stories.tsx'))
    .map((f) => f.replace(/\.stories\.tsx$/, ''));

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function axeViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return violations.map(
    (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}

/** Waits until a group page has rendered every tile, finished async content and loaded its fonts. */
async function groupPageReady(page: Page, title: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.locator('[data-catalog-pending]')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/** The item's section heading (`<section id={item} aria-labelledby>` → `<h2>`). */
const itemHeading = (page: Page, item: string) =>
  page.locator(`section#${item}`).getByRole('heading', { level: 2 }).first();

test('the home map lists every group and every item', async ({ page }) => {
  await page.goto('/catalog.html');
  await expect(page.getByRole('heading', { level: 1, name: 'EdgePong catalog' })).toBeVisible();
  await expect(page).toHaveTitle('EdgePong catalog');
  // The map is the page's content; the tree beside it links the same items.
  const map = page.getByRole('main');
  const groupHeadings = map.getByRole('heading', { level: 2 });
  await expect(groupHeadings).toHaveText([...GROUPS.map((g) => g.title), 'Viewport presets']);
  for (const group of GROUPS) {
    await expect(
      map.getByRole('heading', { level: 2, name: group.title }).getByRole('link'),
      `group link ${group.slug}`,
    ).toHaveAttribute('href', `?group=${group.slug}`);
    for (const item of itemSlugs(group.slug)) {
      await expect(
        map.locator(`a[href="?group=${group.slug}#${item}"]`),
        `item link ${group.slug}#${item}`,
      ).toHaveCount(1);
    }
  }
});

test('an item link opens its group page scrolled to the item', async ({ page }) => {
  await page.goto('/catalog.html');
  await page.getByRole('main').locator('a[href="?group=table#score-digit"]').click();
  await expect(page).toHaveURL(/\/catalog\.html\?group=table#score-digit$/);
  await groupPageReady(page, 'Table');
  await expect(page).toHaveTitle('Table · EdgePong catalog');
  await expect(itemHeading(page, 'score-digit')).toHaveText('Score digit');
  await expect(itemHeading(page, 'score-digit')).toBeInViewport();
  await expect(itemHeading(page, 'score-digit')).toBeFocused();
  // The last item of a long page: it is in view because the page scrolled, not because it was there anyway.
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test('a deep link scrolls to its item after async content and fonts', async ({ page }) => {
  await page.goto('/catalog.html?group=screens#summary');
  await groupPageReady(page, 'Screens');
  await expect(itemHeading(page, 'summary')).toHaveText('Summary');
  await expect(itemHeading(page, 'summary')).toBeInViewport();
  await expect(itemHeading(page, 'summary')).toBeFocused();
});

test('the Open menu links the story alone and in each viewport frame', async ({ page }) => {
  await page.goto('/catalog.html?group=table#score-digit');
  await groupPageReady(page, 'Table');
  const section = page.locator('section#score-digit');
  await section
    .getByRole('button', { name: /^Open / })
    .first()
    .click();
  const menu = page.locator(':popover-open');
  await expect(menu).toHaveCount(1);
  await expect(menu.getByRole('link')).toHaveCount(8);
  await menu.getByRole('link', { name: 'phone 390 × 844' }).click();
  await expect(page).toHaveURL(/\?story=score-digit%2F[^&]+&frame=phone$/);
  await expect(page.locator('[data-catalog-story]')).toBeVisible();
});

test('an unknown story or frame is named, with a way back', async ({ page }) => {
  await page.goto('/catalog.html?story=nope');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unknown story “nope”');
  await expect(page.getByRole('link', { name: 'Back to the catalog' })).toBeVisible();

  await page.goto('/catalog.html?story=game-chips%2Fseven&frame=watch');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unknown frame “watch”');
  await expect(page.getByRole('link', { name: 'Back to the catalog' })).toBeVisible();
  await expect(page.locator('[data-catalog-story]')).toHaveCount(0);
});

test('an unknown group shows the home map with a banner', async ({ page }) => {
  await page.goto('/catalog.html?group=nope');
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Nothing called “nope” in the catalog',
  );
  await expect(page.getByRole('heading', { level: 1, name: 'EdgePong catalog' })).toBeVisible();
});

/** The left tree (a sticky column from 820 px; a "Menu" disclosure above the content below that). */
const tree = (page: Page) => page.getByRole('navigation', { name: 'Catalog' });

test('scrolling a group page marks the item in view in the tree', async ({ page }) => {
  await page.goto('/catalog.html?group=table');
  await groupPageReady(page, 'Table');
  const link = tree(page).locator('a[href="?group=table#saving-ball"]');
  await expect(link).not.toHaveAttribute('aria-current', 'location');
  await page.locator('section#saving-ball').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await expect(link).toHaveAttribute('aria-current', 'location');
  await expect(tree(page).locator('[aria-current="location"]')).toHaveCount(1);
  // Score digit follows the tall court: the court's tail still in view must not win over it.
  await page.locator('section#score-digit').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await expect(tree(page).locator('a[href="?group=table#score-digit"]')).toHaveAttribute(
    'aria-current',
    'location',
  );
});

test('a group page with no item chosen opens at the top', async ({ page }) => {
  // The Table page holds a story that focuses its button on mount (the game-end overlay); that must not scroll.
  await page.goto('/catalog.html?group=table');
  await groupPageReady(page, 'Table');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Table' })).toBeInViewport();
  await expect(tree(page).locator('a[href="?group=table#game-end-overlay"]')).not.toHaveAttribute(
    'aria-current',
    'location',
  );
  expect(
    await page.evaluate(() => document.querySelector('main')?.contains(document.activeElement)),
  ).toBe(false);
});

test('at desktop the tree is a sticky column with no Menu toggle', async ({ page }) => {
  await page.goto('/catalog.html?group=table#score-digit');
  await groupPageReady(page, 'Table');
  await expect(tree(page).getByText('Menu', { exact: true })).toBeHidden();
  // Scrolled to the last item, the column is still in view.
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(tree(page).getByRole('link', { name: 'Saving ball' })).toBeInViewport();
  await expect(tree(page).getByRole('searchbox', { name: 'Search the catalog' })).toBeInViewport();
});

test('crossing 820 px folds the tree into Menu and unfolds it into the column', async ({
  page,
}) => {
  await page.goto('/catalog.html?group=table');
  await groupPageReady(page, 'Table');
  const link = tree(page).getByRole('link', { name: 'Saving ball' });
  await expect(link).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(tree(page).getByText('Menu', { exact: true })).toBeVisible();
  await expect(link).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(link).toBeVisible();
});

test('search filters the tree and Enter opens the first match', async ({ page }) => {
  await page.goto('/catalog.html?group=table');
  await groupPageReady(page, 'Table');
  await page.keyboard.press('/');
  const box = tree(page).getByRole('searchbox', { name: 'Search the catalog' });
  await expect(box).toBeFocused();
  await box.fill('stepper');
  await expect(tree(page).getByRole('link')).toHaveText(['Controls']);
  await box.fill('zzz');
  await expect(tree(page).getByRole('status')).toHaveText('No items match');
  await box.press('Enter');
  await expect(page).toHaveURL(/\?group=table$/);
  await box.fill('stepper');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/catalog\.html\?group=controls#controls$/);
  await groupPageReady(page, 'Controls');
  await expect(page.locator('section#controls')).toBeInViewport();
});

test('the home map has the tree and search: "/" focuses it, Enter opens the first match', async ({
  page,
}) => {
  await page.goto('/catalog.html');
  await expect(page.getByRole('heading', { level: 1, name: 'EdgePong catalog' })).toBeVisible();
  // Every group is listed, folded (no group page is current).
  await expect(tree(page).locator('summary').filter({ hasNotText: 'Menu' })).toHaveText(
    GROUPS.map((g) => g.title),
  );
  await page.keyboard.press('/');
  const box = tree(page).getByRole('searchbox', { name: 'Search the catalog' });
  await expect(box).toBeFocused();
  // Components shown only inside another item's states are found by their own names.
  for (const [name, item] of [
    ['List row', 'List view'],
    ['Empty state', 'List view'],
    ['Inline error', 'List view'],
  ] as const) {
    await box.fill(name);
    await expect(tree(page).getByRole('link', { name: item }), name).toBeVisible();
  }
  await box.fill('stepper');
  await expect(tree(page).getByRole('link')).toHaveText(['Controls']);
  await box.press('Enter');
  await expect(page).toHaveURL(/\/catalog\.html\?group=controls#controls$/);
  await groupPageReady(page, 'Controls');
  await expect(page.locator('section#controls')).toBeInViewport();
});

test.describe('at phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the Menu disclosure opens the tree and its links work; axe, no overflow', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await recordCspViolations(page);
    await page.goto('/catalog.html?group=table');
    await groupPageReady(page, 'Table');
    const link = tree(page).getByRole('link', { name: 'Saving ball' });
    await expect(link).toBeHidden();
    await tree(page).getByText('Menu', { exact: true }).click();
    await expect(link).toBeVisible();
    expect.soft(await axeViolations(page), 'axe').toEqual([]);
    expect.soft(await cspViolations(page), 'CSP').toEqual([]);
    expect.soft(await pageOverflowPx(page), 'horizontal overflow').toBe(0);
    await link.click();
    await expect(page).toHaveURL(/\?group=table#saving-ball$/);
    // The menu folds again so the chosen item is not pushed down by the open tree.
    await expect(link).toBeHidden();
    await expect(itemHeading(page, 'saving-ball')).toBeInViewport();
    await expect(itemHeading(page, 'saving-ball')).toBeFocused();
  });

  test('"/" opens the folded Menu and focuses the search', async ({ page }) => {
    await page.goto('/catalog.html?group=table');
    await groupPageReady(page, 'Table');
    const box = tree(page).getByRole('searchbox', { name: 'Search the catalog' });
    await expect(box).toBeHidden();
    await page.keyboard.press('/');
    await expect(box).toBeVisible();
    await expect(box).toBeFocused();
  });
});

const PAGE_VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  // Wide enough for the tree column but too short for it: the column scrolls.
  { name: 'phone-land', width: 844, height: 390 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

for (const viewport of PAGE_VIEWPORTS) {
  test.describe(`at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('the home map: axe, CSP, no overflow', async ({ page }) => {
      await recordCspViolations(page);
      await page.goto('/catalog.html');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect.soft(await axeViolations(page)).toEqual([]);
      expect.soft(await cspViolations(page)).toEqual([]);
      expect.soft(await pageOverflowPx(page)).toBe(0);
    });

    for (const group of GROUPS) {
      test(`the ${group.slug} page: axe, CSP, no overflow, nothing open, scrolls`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await recordCspViolations(page);
        await page.goto(`/catalog.html?group=${group.slug}`);
        await groupPageReady(page, group.title);
        expect.soft(await page.locator('main').count(), 'one main landmark').toBe(1);
        expect.soft(await page.locator('dialog[open]').count(), 'open dialogs').toBe(0);
        expect.soft(await page.locator(':popover-open').count(), 'open popovers').toBe(0);
        expect.soft(await scrollLocked(page), 'scroll lock on the page').toBe(false);
        expect.soft(await axeViolations(page), 'axe').toEqual([]);
        expect.soft(await cspViolations(page), 'CSP').toEqual([]);
        expect.soft(await pageOverflowPx(page), 'horizontal overflow').toBe(0);
      });
    }
  });
}

async function pageOverflowPx(page: Page): Promise<number> {
  return page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
}

async function scrollLocked(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [document.documentElement, document.body].some((el) => {
      const { overflow, overflowY } = getComputedStyle(el);
      return [overflow, overflowY].some((v) => v === 'hidden' || v === 'clip');
    }),
  );
}
