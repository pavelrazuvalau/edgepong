import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cspViolations, openStory, overflowOf, recordCspViolations } from './catalog-page.js';

// The new-match screens in a real browser WITH motion (no reduced-motion emulation): settings, the fair toss and
// the enter-result form, then an entered result through the summary into the in-memory core. Nothing races real
// time: the toss marks how it ended (`data-toss`: 'done' | 'skipped'), a MutationObserver installed before the page
// runs records every flight the toss ball counts (`data-flights`) and whether Motion moved it, and the skip test
// pauses the page clock so the flights wait for the test.
//
// The toss stories draw from seededRandom(1) (apps/web/src/catalog/stories/new-match.stories.tsx): its first toss
// is the right end after 7 bounces, its second the right end after 11 (drawToss; toss.spec.ts pins the draw).

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const T0 = new Date('2026-01-01T00:00:00Z');
const FIRST = { serving: 'right', bounces: 7 };
const SECOND = { serving: 'right', bounces: 11 };

type Toss = { bounces: string | null; flights: string[]; moved: boolean };
type RecWindow = Window & { __tosses?: Toss[] };

/** Records each toss ball: its drawn bounce count, every flight it counts, in order, and whether it moved. */
async function recordTosses(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const tosses: Toss[] = [];
    (window as RecWindow).__tosses = tosses;
    const seen = new WeakMap<Element, Toss>();
    const sample = () => {
      const ball = document.querySelector('[data-testid="toss-ball"]');
      if (!ball) return;
      let toss = seen.get(ball);
      if (!toss) {
        toss = { bounces: ball.getAttribute('data-bounces'), flights: [], moved: false };
        seen.set(ball, toss);
        tosses.push(toss);
      }
      const flight = ball.getAttribute('data-flights');
      if (flight !== null && toss.flights.at(-1) !== flight) toss.flights.push(flight);
      if (ball.getAttribute('style')) toss.moved = true;
    };
    new MutationObserver(sample).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  });
}

const tosses = (page: Page) => page.evaluate(() => (window as RecWindow).__tosses ?? []);
const styleCount = (page: Page) => page.evaluate(() => document.querySelectorAll('style').length);
const count = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
const toss = (page: Page) => page.getByTestId('toss');
const half = (page: Page, name: string) =>
  page.getByRole('button', { name: `${name} serves first` });
const field = (page: Page, name: string, game: number) =>
  page.getByRole('textbox', { name: `${name}, game ${game}` });

async function expectClean(page: Page, styles: number): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
  expect(await cspViolations(page)).toEqual([]);
  expect(await styleCount(page), 'no <style> element added').toBe(styles);
  expect(await overflowOf(page)).toEqual({ pageOverflowPx: 0, overflowingElements: [] });
}

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await recordCspViolations(page);
  await recordTosses(page);
});

test('settings send the format and the preset rules', async ({ page }) => {
  await openStory(page, 'new-match/settings');
  const styles = await styleCount(page);
  const sent = () => page.locator('[data-sent]').getAttribute('data-sent');
  await page.getByRole('radio', { name: '1 game' }).click();
  await page.getByRole('button', { name: 'Score live' }).click();
  expect(JSON.parse((await sent()) ?? '{}')).toMatchObject({
    action: 'live',
    rated: true,
    rules: { gamesToWin: 1, pointsPerGame: 11, servesPerTurn: 2 },
  });
  await page.getByRole('radio', { name: 'Bo7' }).click();
  await page.getByRole('button', { name: /Game to/ }).click();
  await page.getByRole('radio', { name: '21 points' }).click();
  await page.getByRole('switch', { name: 'Counts for rating' }).click();
  await page.getByRole('button', { name: 'Enter result' }).click();
  expect(JSON.parse((await sent()) ?? '{}')).toMatchObject({
    action: 'result',
    rated: false,
    rules: { gamesToWin: 4, pointsPerGame: 21, servesPerTurn: 5 },
  });
  await expectClean(page, styles);
});

test('Random toss flies exactly the drawn bounces and serves the drawn end', async ({ page }) => {
  await openStory(page, 'new-match/toss');
  const styles = await styleCount(page);
  const start = page.getByRole('button', { name: 'Start match' });
  await expect(start).toBeDisabled();
  await page.getByRole('button', { name: 'Random toss' }).click();
  await expect(toss(page)).toHaveAttribute('data-toss', 'done');
  expect(await tosses(page)).toEqual([
    { bounces: String(FIRST.bounces), flights: count(FIRST.bounces), moved: true },
  ]);
  await expect(page.getByTestId('serve-ball')).toHaveAttribute('data-side', FIRST.serving);
  await expect(half(page, 'Igor')).toHaveAttribute('aria-pressed', 'true');
  await expect(half(page, 'Anna')).toHaveAttribute('aria-pressed', 'false');
  await start.click();
  await expect(page.locator('[data-start]')).toHaveAttribute(
    'data-start',
    JSON.stringify({ firstServer: 'B', leftSide: 'A' }),
  );
  await expectClean(page, styles);
});

test('a tap skips the toss to its result; after Swap sides the drawn end is the other player', async ({
  page,
}) => {
  // timers wait for the test: the toss cannot land on its own before the tap
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1_000));
  await openStory(page, 'new-match/toss');
  const styles = await styleCount(page);
  await page.getByRole('button', { name: 'Random toss' }).click();
  await expect(toss(page)).toHaveAttribute('data-toss', 'tossing');
  await half(page, 'Anna').click();
  await expect(toss(page)).toHaveAttribute('data-toss', 'skipped');
  // the skip settles every flight at once and serves the drawn end, never the tapped half
  await expect(half(page, 'Igor')).toHaveAttribute('aria-pressed', 'true');
  expect((await tosses(page))[0]?.flights.at(-1)).toBe(String(FIRST.bounces));
  await expect(page.locator('[data-start]')).toHaveAttribute('data-start', '');

  await page.clock.resume();
  await page.getByRole('button', { name: 'Swap sides' }).click();
  await page.getByRole('button', { name: 'Random toss' }).click();
  await expect(toss(page)).toHaveAttribute('data-toss', 'done');
  expect((await tosses(page))[1]).toEqual({
    bounces: String(SECOND.bounces),
    flights: count(SECOND.bounces),
    moved: true,
  });
  // Anna stands on the right after the swap
  await expect(page.getByTestId('serve-ball')).toHaveAttribute('data-side', SECOND.serving);
  await expect(half(page, 'Anna')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.locator('[data-start]')).toHaveAttribute(
    'data-start',
    JSON.stringify({ firstServer: 'A', leftSide: 'B' }),
  );
  await expectClean(page, styles);
});

test('typing a result moves the cursor on, adds rows while undecided and totals the games', async ({
  page,
}) => {
  await openStory(page, 'new-match/enter-result');
  const styles = await styleCount(page);
  const total = page.getByTestId('result-total');
  const go = page.getByRole('button', { name: 'Continue' });
  await field(page, 'Anna', 1).click();
  await page.keyboard.type('11');
  await expect(field(page, 'Igor', 1)).toBeFocused();
  await page.keyboard.type('7');
  await page.keyboard.press('Tab');
  await expect(field(page, 'Anna', 2)).toBeFocused();
  await expect(total).toHaveText('1 : 0');
  await page.keyboard.type('9');
  await page.keyboard.press('Tab');
  await page.keyboard.type('11');
  await expect(field(page, 'Anna', 3)).toBeFocused();
  await expect(total).toHaveText('1 : 1');
  await expect(go).toBeDisabled();
  await page.keyboard.type('11');
  await page.keyboard.type('5');
  await expect(total).toHaveText('2 : 1');
  await expect(page.getByRole('group', { name: /^Game \d$/ })).toHaveCount(3);
  await go.click();
  expect(
    JSON.parse((await page.locator('[data-outcome]').getAttribute('data-outcome')) ?? '{}'),
  ).toEqual({
    kind: 'played',
    winner: 'A',
    games: [
      [11, 7],
      [9, 11],
      [11, 5],
    ],
  });
  await expectClean(page, styles);
});

test('one game: one row, the game rule in words, a deuce run accepted', async ({ page }) => {
  await openStory(page, 'new-match/enter-result-one-game');
  const styles = await styleCount(page);
  await field(page, 'Павел', 1).click();
  await page.keyboard.type('11');
  await page.keyboard.type('10');
  await expect(page.getByRole('alert')).toHaveText(
    'Game 1 cannot end 11 : 10: a game ends at 11, or two points clear after 10 all',
  );
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await expectClean(page, styles);
  await field(page, 'Павел', 1).fill('23');
  await field(page, 'Игорь', 1).fill('21');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('group', { name: /^Game \d$/ })).toHaveCount(1);
  await expect(page.getByTestId('result-total')).toHaveText('1 : 0');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test.describe('at 320 px', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('seven 21-point games with long names fit', async ({ page }) => {
    await openStory(page, 'new-match/enter-result-bo7');
    const styles = await styleCount(page);
    const games = [
      [21, 15],
      [15, 21],
      [23, 21],
      [19, 21],
      [21, 9],
      [20, 22],
      [21, 18],
    ];
    for (const [i, [a, b]] of games.entries()) {
      await page
        .getByRole('textbox', { name: `game ${i + 1}` })
        .first()
        .fill(String(a));
      await page
        .getByRole('textbox', { name: `game ${i + 1}` })
        .last()
        .fill(String(b));
    }
    await expect(page.getByTestId('result-total')).toHaveText('4 : 3');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
    await expectClean(page, styles);
  });
});

test('an entered result: Continue → summary, Back keeps the typed games, Confirm records it', async ({
  page,
}) => {
  await openStory(page, 'new-match/entered-flow');
  const styles = await styleCount(page);
  const scores = [
    ['11', '7'],
    ['9', '11'],
    ['11', '5'],
  ];
  for (const [i, [a = '', b = '']] of scores.entries()) {
    await field(page, 'Anna', i + 1).fill(a);
    await field(page, 'Igor', i + 1).fill(b);
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  const summary = page.getByRole('region', { name: 'Match result' });
  await expect(summary).toHaveAttribute('data-story-end', 'done');
  await expect(page.getByRole('list', { name: 'Games' }).getByRole('listitem')).toHaveCount(3);

  await page.getByRole('button', { name: 'Back to scoring' }).click();
  await expect(summary).toHaveCount(0);
  await expect(field(page, 'Anna', 3)).toHaveValue('11');
  await expect(field(page, 'Igor', 3)).toHaveValue('5');
  await expect(page.getByTestId('result-total')).toHaveText('2 : 1');

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(summary).toHaveAttribute('data-story-end', 'done');
  await page.getByRole('button', { name: 'Confirm result' }).click();
  const elo = page.getByRole('group', { name: 'Rating change' });
  await expect(elo).toBeVisible();
  await expect(elo).toContainText('1500 →');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  await expectClean(page, styles);
});
