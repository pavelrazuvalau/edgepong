import { expect, test, type Locator } from '@playwright/test';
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
// with reduced motion the replay is an instant jump to the final frame. The page's animations are frozen (CDP
// playback rate 0) while each case reads the ball once, two frames after the click (React commits and Motion starts
// in the next frame): no polling and no race with the token's length, so the pair tells the two modes apart.
/** The ball's x offset and its running animations, read once two animation frames from now. */
const ballAfterTwoFrames = (ball: Locator) =>
  ball.evaluate(
    (el) =>
      new Promise<{ x: number; running: number }>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            resolve({
              x: new DOMMatrix(getComputedStyle(el).transform).m41,
              running: el.getAnimations().filter((a) => a.playState === 'running').length,
            });
          }),
        );
      }),
  );

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`replaying the motion tokens raises no CSP violation (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await recordCspViolations(page);
    await openStory(page, 'foundations/motion');
    const cdp = await page.context().newCDPSession(page);
    // Detached even when a check fails, so the session does not outlive its test.
    try {
      await cdp.send('Animation.enable');
      const buttons = page.getByRole('button', { name: /^Replay/ });
      const count = await buttons.count();
      expect(count, 'one replay button per token').toBe(4);
      for (let i = 0; i < count; i++) {
        await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
        await buttons.nth(i).click();
        const ball = page.locator('ul li').nth(i).locator('div div');
        const frame = await ballAfterTwoFrames(ball);
        await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
        if (reducedMotion === 'reduce') {
          expect(frame, `ball ${i} is at its final frame at once, with no animation`).toEqual({
            x: 240,
            running: 0,
          });
        } else {
          expect(frame.running, `ball ${i} is animating`).toBe(1);
          await expect
            .poll(() => ball.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41), {
              message: `ball ${i} reaches its final frame`,
            })
            .toBe(240);
        }
      }
    } finally {
      await cdp.detach();
    }
    expect(await cspViolations(page), 'CSP violations while replaying').toEqual([]);
    expect(
      await page.evaluate(() => document.querySelectorAll('style').length),
      'no <style> element injected',
    ).toBe(0);
  });
}
