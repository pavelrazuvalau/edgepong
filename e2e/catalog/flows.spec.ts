import { expect, test, type Page } from '@playwright/test';
import {
  cspViolations,
  openStory,
  recordCspViolations,
  runClock,
  summaryTimings,
} from './catalog-page.js';

// The prototype flows (spec §10, §12, §13) over the catalog's in-memory app core, from the settings to the saved
// result: `flows/live-match` (settings → toss → scorer → summary → Play again) and `flows/enter-result`
// (settings → form → summary). Nothing races real time: every step waits on what the page shows (roles, text,
// attributes); with motion the page clock is paused before the first decisive point, so the summary's beats wait
// for the test: it runs the clock for the story's length (`storyDurationMs`, read from the catalog) or taps to skip.
//
// The toss draws from seededRandom(1) (`?seed=`, default 1): its first toss is the right end after 7 bounces
// (drawToss; entities/match/model/toss.spec.ts pins the draw). Pavel stands at the left end, so Igor wins the lot
// and chooses to serve.

const T0 = new Date('2026-01-01T00:00:00Z');

type Watch = { errors: string[] };

/** Records every console error and uncaught exception of the page. */
function watchConsole(page: Page): Watch {
  const watch: Watch = { errors: [] };
  page.on('console', (msg) => {
    if (msg.type() === 'error') watch.errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (error) => watch.errors.push(`pageerror: ${error.message}`));
  return watch;
}

async function expectNoErrors(page: Page, watch: Watch): Promise<void> {
  expect(await cspViolations(page)).toEqual([]);
  expect(watch.errors).toEqual([]);
}

const half = (page: Page, name: string) => page.getByRole('button', { name: `Point to ${name}` });
const header = (page: Page) => page.getByText(/^Best of 3 · Game \d$/);
const region = (page: Page) => page.getByRole('region', { name: 'Match result' });
const tapSummary = (page: Page) => region(page).click({ position: { x: 8, y: 8 } });
const gameEnd = (page: Page, name: string) => page.getByRole('group', { name: `Game to ${name}` });

async function points(page: Page, name: string, n: number): Promise<void> {
  for (let i = 0; i < n; i += 1) await half(page, name).click();
}

/** Settings → Score live → Random toss (Igor wins the lot, chooses to serve) → Start match. */
async function startLive(page: Page): Promise<void> {
  await expect(page.getByRole('radio', { name: 'Bo3' })).toBeChecked();
  await page.getByRole('button', { name: 'Score live' }).click();
  await tossAndStart(page);
}

async function tossAndStart(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Random toss' }).click();
  await expect(page.getByTestId('toss')).toHaveAttribute('data-toss', 'done');
  await page
    .getByRole('group', { name: 'Igor won the toss and chooses' })
    .getByRole('button', { name: 'Serve' })
    .click();
  await expect(page.getByRole('button', { name: 'Igor serves first' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(header(page)).toHaveText('Best of 3 · Game 1');
}

/**
 * Game 1 to Pavel 11:0 by taps, an undo across the game boundary (back to 10:0 in game 1) and the point again;
 * game 2 to Igor 11:0; game 3: a point, Pavel's timeout from the referee sheet, an edit to 5:3, then taps to
 * Pavel's match point (10:3). Leaves the scorer one tap from the end of the match.
 */
async function playToMatchPoint(page: Page): Promise<void> {
  await points(page, 'Pavel', 11);
  await expect(gameEnd(page, 'Pavel')).toContainText('11 : 0 · games 1 : 0');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(gameEnd(page, 'Pavel')).toHaveCount(0);
  await expect(header(page)).toHaveText('Best of 3 · Game 1');
  await expect(half(page, 'Pavel')).toHaveAccessibleDescription(/^Score 10, 0 games won/);
  await half(page, 'Pavel').click();
  await gameEnd(page, 'Pavel').getByRole('button', { name: 'Next game' }).click();
  await expect(header(page)).toHaveText('Best of 3 · Game 2');

  await points(page, 'Igor', 11);
  await gameEnd(page, 'Igor').getByRole('button', { name: 'Next game' }).click();
  await expect(header(page)).toHaveText('Best of 3 · Game 3');

  await half(page, 'Pavel').click();
  await page.getByRole('button', { name: 'Referee' }).click();
  const sheet = page.getByRole('dialog', { name: 'Referee' });
  const timeout = sheet.getByRole('region', { name: 'Pavel' }).getByRole('button', {
    name: 'Timeout',
  });
  await timeout.click();
  await expect(timeout).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit score' });
  const stepper = (name: string) =>
    edit.getByRole('group', { name, exact: true }).getByRole('button', { name: 'Increase' });
  for (let i = 0; i < 4; i += 1) await stepper('Pavel').click();
  for (let i = 0; i < 3; i += 1) await stepper('Igor').click();
  await edit.getByRole('button', { name: 'Apply score' }).click();
  await expect(edit).toBeHidden();
  await expect(half(page, 'Pavel')).toHaveAccessibleDescription(/^Score 5, 1 game won/);
  await expect(half(page, 'Igor')).toHaveAccessibleDescription(/^Score 3, 1 game won/);

  await points(page, 'Pavel', 5);
  await expect(half(page, 'Pavel')).toHaveAccessibleDescription(/^Score 10, 1 game won/);
}

/**
 * The decisive point is held on the summary; Back to scoring drops it and the scorer is where it was. With motion
 * `playStory` runs the paused page clock through the story; with reduced motion the decision shows at once.
 */
async function backToScoring(page: Page, playStory?: () => Promise<void>): Promise<void> {
  await half(page, 'Pavel').click();
  if (playStory) await playStory();
  const back = page.getByRole('button', { name: 'Back to scoring' });
  await expect(back).toBeVisible();
  await expect(page.getByRole('list', { name: 'Games' }).getByRole('listitem')).toHaveCount(3);
  await back.click();
  await expect(region(page)).toHaveCount(0);
  await expect(header(page)).toHaveText('Best of 3 · Game 3');
  await expect(half(page, 'Pavel')).toHaveAccessibleDescription(/^Score 10, 1 game won/);
}

/** After a save: the Elo read from the rating projection, then Play again leads to the toss. */
async function eloThenPlayAgain(page: Page, names: [string, string]): Promise<void> {
  const elo = page.getByRole('group', { name: 'Rating change' });
  await expect(elo).toBeVisible();
  await expect(elo).toContainText(/1500 → 15\d\d/);
  await expect(elo.getByRole('img', { name: /^up \d+$/ })).toBeVisible();
  await expect(elo.getByRole('img', { name: /^down \d+$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(region(page)).toHaveCount(0);
  await expect(page.getByTestId('toss')).toHaveAttribute('data-toss', 'idle');
  for (const name of names) {
    await expect(page.getByRole('button', { name: `${name} serves first` })).toBeVisible();
  }
}

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await recordCspViolations(page);
});

test('live match: score a Bo3, undo, referee, edit, back to scoring, skip, confirm, Elo, Play again', async ({
  page,
}) => {
  const watch = watchConsole(page);
  // The page clock flows as real time until the decisive point; then it is paused so the summary waits for the test.
  await page.clock.install({ time: T0 });
  await openStory(page, 'flows/live-match');
  const timings = await summaryTimings(page);
  await startLive(page);
  await playToMatchPoint(page);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 1_000));
  await backToScoring(page, async () => {
    await expect(region(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to scoring' })).toHaveCount(0);
    await runClock(page, timings.story(3));
    await expect(region(page)).toHaveAttribute('data-story-end', 'done');
  });

  await half(page, 'Pavel').click();
  await expect(region(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm result' })).toHaveCount(0);
  await tapSummary(page);
  await expect(region(page)).toHaveAttribute('data-story-end', 'skipped');
  await page.getByRole('button', { name: 'Confirm result' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible();
  // the loader's minimum and the ball popping away; the Elo beat then waits on the clock
  await runClock(page, timings.saveToElo);
  await expect(page.getByRole('group', { name: 'Rating change' })).toBeVisible();
  await tapSummary(page);
  await expect(region(page)).toHaveAttribute('data-elo-end', 'skipped');
  await page.clock.resume();
  await eloThenPlayAgain(page, ['Pavel', 'Igor']);
  await expectNoErrors(page, watch);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('live match: the same flow shows each final frame', async ({ page }) => {
    const watch = watchConsole(page);
    await openStory(page, 'flows/live-match');
    await startLive(page);
    await playToMatchPoint(page);
    await backToScoring(page);
    await half(page, 'Pavel').click();
    await expect(region(page)).not.toHaveAttribute('data-story-end');
    await page.getByRole('button', { name: 'Confirm result' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible();
    await eloThenPlayAgain(page, ['Pavel', 'Igor']);
    // Play again starts a new match with the same players and format
    await tossAndStart(page);
    await expect(half(page, 'Pavel')).toHaveAccessibleDescription(/^Score 0, 0 games won/);
    await expectNoErrors(page, watch);
  });
});

test('enter result: a Cyrillic name, Back keeps the typed games, Confirm records it', async ({
  page,
}) => {
  const watch = watchConsole(page);
  const anna = 'Анна Кузнецова';
  const field = (name: string, game: number) =>
    page.getByRole('textbox', { name: `${name}, game ${game}` });
  // the summary's beats wait on the paused page clock; the test runs it for each sequence's length
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1_000));
  await openStory(page, 'flows/enter-result');
  const timings = await summaryTimings(page);
  // The decision and its actions wait for the story: none shows before the clock runs (the lower bound).
  const playStory = async () => {
    await expect(region(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to scoring' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Confirm result' })).toHaveCount(0);
    await runClock(page, timings.story(3));
    await expect(region(page)).toHaveAttribute('data-story-end', 'done');
  };
  await expect(page.getByText(anna)).toBeVisible();
  await page.getByRole('button', { name: 'Enter result' }).click();
  const scores = [
    ['11', '7'],
    ['9', '11'],
    ['11', '5'],
  ];
  for (const [i, [a = '', b = '']] of scores.entries()) {
    await field('Pavel', i + 1).fill(a);
    await field(anna, i + 1).fill(b);
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  await playStory();
  await expect(region(page)).toContainText(anna);
  await expect(page.getByRole('list', { name: 'Games' }).getByRole('listitem')).toHaveCount(3);

  await page.getByRole('button', { name: 'Back to scoring' }).click();
  await expect(region(page)).toHaveCount(0);
  await expect(field('Pavel', 3)).toHaveValue('11');
  await expect(field(anna, 3)).toHaveValue('5');
  await expect(page.getByTestId('result-total')).toHaveText('2 : 1');

  await page.getByRole('button', { name: 'Continue' }).click();
  await playStory();
  await page.getByRole('button', { name: 'Confirm result' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible();
  await runClock(page, timings.saveToElo + timings.elo);
  await expect(region(page)).toHaveAttribute('data-elo-end', 'done');
  await eloThenPlayAgain(page, ['Pavel', anna]);
  await expectNoErrors(page, watch);
});
