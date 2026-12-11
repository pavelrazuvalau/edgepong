import { expect, type Page } from '@playwright/test';

type SummaryTimings = { storyMs: number[]; saveToEloMs: number; eloMs: number };
type CatalogWindow = Window & {
  __CATALOG__?: { ids: string[]; summary: SummaryTimings };
  __violations?: string[];
};

/** Opens the catalog index and returns the ids of every registered story (`window.__CATALOG__`). */
export async function storyIds(page: Page): Promise<string[]> {
  await page.goto('/catalog.html');
  await page.waitForFunction(() => (window as CatalogWindow).__CATALOG__ !== undefined);
  return page.evaluate(() => (window as CatalogWindow).__CATALOG__?.ids ?? []);
}

/**
 * Opens one story alone (`?story=<id>`) and waits until it is rendered with its fonts. A story that builds its data
 * asynchronously (an in-memory core) shows a `[data-catalog-pending]` element until it is ready.
 */
export async function openStory(page: Page, id: string): Promise<void> {
  await page.goto(`/catalog.html?story=${encodeURIComponent(id)}`);
  await expect(page.locator('[data-catalog-story]')).toBeVisible();
  await expect(page.locator('[data-catalog-pending]')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/**
 * The summary's lengths with motion, from the catalog page (apps/web `storyDurationMs`, `SAVE_TO_ELO_MS`,
 * `ELO_DURATION_MS`): a test runs the page clock for exactly this long instead of waiting on real time (06 §5).
 */
export async function summaryTimings(
  page: Page,
): Promise<{ story: (games: number) => number; saveToElo: number; elo: number }> {
  const timings = await page.evaluate(() => (window as CatalogWindow).__CATALOG__?.summary);
  if (!timings) throw new Error('window.__CATALOG__.summary is missing');
  const story = (games: number) => {
    const ms = timings.storyMs[games];
    if (ms === undefined) throw new Error(`no story length for ${games} games`);
    return ms;
  };
  return { story, saveToElo: timings.saveToEloMs, elo: timings.eloMs };
}

/**
 * Runs the paused page clock forward by `ms` in 10 ms steps. Each step is its own round trip, so the page renders
 * and settles its promise chains between steps (a beat that starts the next timer from a promise, React commits),
 * as it would in real time; the total is exactly `ms`.
 */
export async function runClock(page: Page, ms: number): Promise<void> {
  const STEP = 10;
  for (let t = 0; t < ms; t += STEP) await page.clock.runFor(Math.min(STEP, ms - t));
}

/** Installs, before any page script runs, a listener that records every CSP violation. */
export async function recordCspViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as CatalogWindow;
    w.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__violations?.push(
        `${e.effectiveDirective} blocked ${e.blockedURI} (${e.sourceFile}:${e.lineNumber})`,
      );
    });
  });
}

export async function cspViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as CatalogWindow).__violations ?? []);
}

export type Overflow = { pageOverflowPx: number; overflowingElements: string[] };

/**
 * No horizontal page scroll, and no element inside the story whose content is wider than its box unless the box
 * clips it on purpose (`overflow-x: hidden | clip`; `text-overflow: ellipsis` alone does not clip, so it is no exemption).
 */
export async function overflowOf(page: Page): Promise<Overflow> {
  return page.evaluate(() => {
    const overflowingElements: string[] = [];
    for (const el of document.querySelectorAll('[data-catalog-story] *')) {
      if (el.scrollWidth <= el.clientWidth + 1) continue;
      const style = getComputedStyle(el);
      const clipsOnPurpose = style.overflowX === 'hidden' || style.overflowX === 'clip';
      if (clipsOnPurpose) continue;
      const text = (el.textContent ?? '').trim().slice(0, 40);
      overflowingElements.push(
        `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}"> ${el.scrollWidth}px in ${el.clientWidth}px: "${text}"`,
      );
    }
    const pageOverflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    return { pageOverflowPx, overflowingElements };
  });
}
