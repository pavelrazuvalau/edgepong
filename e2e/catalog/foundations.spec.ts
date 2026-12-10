import { expect, test } from '@playwright/test';
import { cspViolations, openStory, recordCspViolations } from './catalog-page.js';

// Spec §4.2: Fira is self-hosted (same origin, no CDN) with latin and cyrillic glyphs. The type story uses both
// families, so a woff2 of each subset must have been fetched from this origin and be loaded as a font face.
test('the type story loads the latin and cyrillic subsets of both Fira families from this origin', async ({
  page,
}) => {
  await openStory(page, 'foundations/type');
  const { fontUrls, loadedFamilies } = await page.evaluate(() => ({
    fontUrls: performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((name) => name.endsWith('.woff2') || name.endsWith('.woff')),
    loadedFamilies: [...document.fonts]
      .filter((face) => face.status === 'loaded')
      .map((face) => face.family.replaceAll('"', '')),
  }));
  const origin = new URL(page.url()).origin;
  expect(fontUrls.length, 'font files were fetched').toBeGreaterThan(0);
  expect(
    fontUrls.filter((url) => !url.startsWith(`${origin}/`)),
    'no font comes from another origin',
  ).toEqual([]);
  for (const [family, file] of [
    ['Fira Sans', 'fira-sans-'],
    ['Fira Sans Condensed', 'fira-sans-condensed-'],
  ] as const) {
    expect(loadedFamilies, `${family} is loaded`).toContain(family);
    for (const subset of ['latin', 'cyrillic']) {
      expect(
        fontUrls.some((url) => url.includes(`/${file}${subset}-`)),
        `${family}: ${subset} subset fetched`,
      ).toBe(true);
    }
  }
});

// Spec §3/§5: Motion animates through element.style and WAAPI only, so replaying every token is CSP-clean;
// with reduced motion the replay is an instant jump to the final frame.
for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`replaying the motion tokens raises no CSP violation (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await recordCspViolations(page);
    await openStory(page, 'foundations/motion');
    const buttons = page.getByRole('button', { name: /^Replay/ });
    const count = await buttons.count();
    expect(count, 'one replay button per token').toBe(4);
    for (let i = 0; i < count; i++) {
      await buttons.nth(i).click();
      const ball = page.locator('ul li').nth(i).locator('div div');
      await expect
        .poll(() => ball.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41), {
          message: `ball ${i} reaches its final frame`,
        })
        .toBeGreaterThan(100);
    }
    expect(await cspViolations(page), 'CSP violations while replaying').toEqual([]);
    expect(
      await page.evaluate(() => document.querySelectorAll('style').length),
      'no <style> element injected',
    ).toBe(0);
  });
}
