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
 * asynchronously (an in-memory core) shows a `[data-catalog-pending]` element until it is ready. A story that does
 * not render, or stays pending, fails with the evidence; errors raised after it rendered are read with `storyTrouble`.
 */
export async function openStory(page: Page, id: string): Promise<void> {
  const trouble = watchTrouble(page);
  trouble.length = 0;
  const start = Date.now();
  await page.goto(`/catalog.html?story=${encodeURIComponent(id)}`);
  const settled = async (what: string, wait: () => Promise<void>) => {
    try {
      await wait();
    } catch (error) {
      throw new Error(`${id} ${what}: ${await diagnose(page, trouble, start)}`, { cause: error });
    }
  };
  await settled('did not render', () => expect(page.locator('[data-catalog-story]')).toBeVisible());
  await settled('stayed pending', () =>
    expect(page.locator('[data-catalog-pending]')).toHaveCount(0),
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/**
 * Failed requests, uncaught page errors and console errors since the last `openStory` on this page, including those
 * raised after the story rendered (a rejected promise, a `reportError`, an error React logs). A copy.
 */
export function storyTrouble(page: Page): string[] {
  return [...watchTrouble(page)];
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

/**
 * Failed requests, page errors and console errors since the last `openStory` on this page. Once in the container a
 * story did not render within 5 s and left no evidence of why; measured, every story renders within 280 ms of
 * `goto` (about 1 300 loads), and within 3 s even on a quarter of one CPU, so a failure is reported with its cause.
 */
const TROUBLE = new WeakMap<Page, string[]>();

function watchTrouble(page: Page): string[] {
  const known = TROUBLE.get(page);
  if (known) return known;
  const trouble: string[] = [];
  TROUBLE.set(page, trouble);
  page.on('requestfailed', (r) => trouble.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('pageerror', (e) => trouble.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') trouble.push(`console error: ${m.text()}`);
  });
  page.on('crash', () => trouble.push('page crashed'));
  return trouble;
}

async function diagnose(page: Page, trouble: readonly string[], start: number): Promise<string> {
  const state = await page
    .evaluate(() => ({
      readyState: document.readyState,
      root: document.getElementById('root')?.childElementCount ?? -1,
    }))
    .then(
      ({ readyState, root }) => `readyState ${readyState}, #root children ${root}`,
      (e: unknown) => `page state unreadable (${String(e)})`,
    );
  const failed = trouble.length === 0 ? 'none' : trouble.join('; ');
  return `${Date.now() - start} ms after goto; ${state}; failed requests and errors: ${failed}`;
}
