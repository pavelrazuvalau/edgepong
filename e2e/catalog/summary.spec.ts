import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  cspViolations,
  openStory,
  recordCspViolations,
  runClock,
  summaryTimings,
} from './catalog-page.js';

// The match summary in a real browser WITH motion (no reduced-motion emulation): the story, the winner shot, the
// tap-to-skip, Confirm → saving → Elo → final, over the catalog's in-memory core. Nothing races real time:
// - the summary marks how its sequences ended (`data-story-end` / `data-elo-end`: 'done' | 'skipped');
// - a MutationObserver installed before the page runs records every chip count and score the story shows, and
//   whether the shot's ball was moved (Motion writes its transform inline);
// - every test with motion pauses the page clock, so the beats (timers) wait for the test: it runs the clock for
//   the story's length (`storyDurationMs`, read from the catalog), or a tap lands mid-sequence;
// - axe runs once every animation of the page has finished and the checked parts are fully opaque.

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const T0 = new Date('2026-01-01T00:00:00Z');

type Recorded = { chips: number[]; scores: string[]; ballMoved: boolean };
type RecWindow = Window & { __summary?: Recorded };

/** Records, in order and without repeats, the shown chip counts and the scores (from the first chip on). */
async function recordStory(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const rec: Recorded = { chips: [], scores: [], ballMoved: false };
    (window as RecWindow).__summary = rec;
    const sample = () => {
      const list = document.querySelector('ul[aria-label="Games"]');
      const chips = list ? list.querySelectorAll('li:not([aria-hidden="true"])').length : 0;
      if (chips > 0 && rec.chips.at(-1) !== chips) rec.chips.push(chips);
      const score = document
        .querySelector('[data-testid="summary-score"]')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();
      if (score && chips > 0 && rec.scores.at(-1) !== score) rec.scores.push(score);
      if (document.querySelector('[data-testid="shot-ball"]')?.getAttribute('style')) {
        rec.ballMoved = true;
      }
    };
    new MutationObserver(sample).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });
}

const recorded = (page: Page) =>
  page.evaluate(
    () => (window as RecWindow).__summary ?? { chips: [], scores: [], ballMoved: false },
  );
const styleCount = (page: Page) => page.evaluate(() => document.querySelectorAll('style').length);
const confirms = (page: Page) => page.locator('[data-confirms]').getAttribute('data-confirms');
const region = (page: Page) => page.getByRole('region', { name: 'Match result' });
const tap = (page: Page) => region(page).click({ position: { x: 8, y: 8 } });

/** Every animation of the page has finished and every element matching the selectors is fully opaque. */
async function settled(page: Page, selectors: string[]): Promise<void> {
  await page.waitForFunction(
    (sel) =>
      document.getAnimations().every((a) => a.playState !== 'running') &&
      sel.every((s) => {
        const els = [...document.querySelectorAll(s)];
        return els.length > 0 && els.every((el) => getComputedStyle(el).opacity === '1');
      }),
    selectors,
  );
}

async function expectClean(page: Page, styles: number): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
  expect(await cspViolations(page)).toEqual([]);
  expect(await styleCount(page), 'no <style> element added').toBe(styles);
}

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await recordCspViolations(page);
  await recordStory(page);
});

test('the story plays chip by chip with a score tick, shoots over the net, ends on the decision', async ({
  page,
}) => {
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1_000));
  await openStory(page, 'summary/flow');
  const styles = await styleCount(page);
  const timings = await summaryTimings(page);
  await expect(page.getByRole('button', { name: 'Confirm result' })).toHaveCount(0);
  await expect(region(page)).toBeVisible();
  await runClock(page, timings.story(2));
  await expect(region(page)).toHaveAttribute('data-story-end', 'done');
  expect(await recorded(page)).toEqual({
    chips: [1, 2],
    scores: ['1 : 0', '2 : 0'],
    ballMoved: true,
  });
  const confirm = page.getByRole('button', { name: 'Confirm result' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeFocused();
  await expect(page.getByTestId('winner-underline')).toHaveClass(/scale-x-100/);
  await expect(page.getByTestId('shot-ball')).toHaveCount(0);
  expect(await confirms(page)).toBe('0');
  await page.clock.resume();
  await settled(page, ['ul[aria-label="Games"] li']);
  await expectClean(page, styles);
});

test('a tap skips the story without confirming; Confirm → saving → Elo; a tap skips the Elo', async ({
  page,
}) => {
  // timers wait for the test: the story cannot end on its own before the tap
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1_000));
  await openStory(page, 'summary/flow');
  const styles = await styleCount(page);
  await expect(page.getByRole('button', { name: 'Confirm result' })).toHaveCount(0);
  await tap(page);
  await expect(region(page)).toHaveAttribute('data-story-end', 'skipped');
  const confirm = page.getByRole('button', { name: 'Confirm result' });
  await expect(confirm).toBeVisible();
  await expect(page.getByRole('list', { name: 'Games' }).getByRole('listitem')).toHaveCount(2);
  expect(await confirms(page)).toBe('0');

  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible();
  // the loader's minimum and the ball popping away; the Elo beat then waits on the clock
  await runClock(page, (await summaryTimings(page)).saveToElo);
  const elo = page.getByRole('group', { name: 'Rating change' });
  await expect(elo).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  await tap(page);
  await expect(region(page)).toHaveAttribute('data-elo-end', 'skipped');
  const again = page.getByRole('button', { name: 'Play again' });
  await expect(again).toBeVisible();
  await expect(again).toBeFocused();
  await expect(elo).toContainText('1500 →');
  await expect(elo.getByRole('img', { name: /^up \d+$/ })).toBeVisible();
  await expect(elo.getByRole('img', { name: /^down \d+$/ })).toBeVisible();
  expect(await confirms(page)).toBe('1');

  await page.clock.resume();
  await settled(page, [
    'ul[aria-label="Games"] li',
    '[role="group"][aria-label="Rating change"]',
    '[data-testid="summary-final"]',
  ]);
  await expectClean(page, styles);
  await again.click();
  await expect(page.locator('[data-done]')).toHaveAttribute('data-done', 'play-again');
});

test('a refused save keeps the decision: the error, Confirm and Back to scoring; no Elo', async ({
  page,
}) => {
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1_000));
  await openStory(page, 'summary/flow-fails');
  const styles = await styleCount(page);
  const timings = await summaryTimings(page);
  await expect(region(page)).toBeVisible();
  await runClock(page, timings.story(2));
  await expect(region(page)).toHaveAttribute('data-story-end', 'done');
  const confirm = page.getByRole('button', { name: 'Confirm result' });
  await confirm.click();
  // the refusal shows once the loader's minimum has passed (well within the way to the Elo block)
  await runClock(page, timings.saveToElo);
  await expect(page.getByRole('alert')).toHaveText(/The result was not saved/);
  await expect(confirm).toBeFocused();
  await expect(page.getByRole('button', { name: 'Back to scoring' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Rating change' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  expect(await confirms(page)).toBe('1');
  await page.clock.resume();
  await settled(page, ['ul[aria-label="Games"] li']);
  await expectClean(page, styles);
});
