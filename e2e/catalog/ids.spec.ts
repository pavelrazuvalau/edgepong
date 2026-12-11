import { readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { storyIds } from './catalog-page.js';
import { VIEWPORTS } from './viewports.js';

const SCREENSHOTS = new URL('./__screenshots__/', import.meta.url);

// Snapshots of a story after an interaction (a menu or a dialog opened by a click), taken by the spec named beside
// each, at some viewports only; they belong to no story id of their own.
const INTERACTION_SNAPSHOTS = [
  'overlays-dialog-open', // overlays.spec.ts
  'overlays-popover-open', // overlays.spec.ts
  'overlays-sheet-long-open', // overlays.spec.ts
  'overlays-sheet-open', // overlays.spec.ts
  'scorer-edit-open', // scorer.spec.ts
  'scorer-referee-open', // scorer.spec.ts
  'scorer-server-dialog', // scorer.spec.ts
  'structure-top-bar-open-12', // structure.spec.ts
  'structure-top-bar-open-3', // structure.spec.ts
] as const;

const fileName = (base: string, viewport: string) => `${base}--${viewport}.png`;

// The sweep (sweep.spec.ts) snapshots every story at every viewport as `<id with / as ->--<viewport>.png`.
test('every story has its snapshots and every snapshot has a story', async ({ page }) => {
  const ids = await storyIds(page);
  expect(ids.length, 'the catalog registers at least one story').toBeGreaterThan(0);

  const expected = new Set(
    ids.flatMap((id) => VIEWPORTS.map((v) => fileName(id.replaceAll('/', '-'), v.name))),
  );
  const allowed = new Set(
    INTERACTION_SNAPSHOTS.flatMap((base) => VIEWPORTS.map((v) => fileName(base, v.name))),
  );
  const files = readdirSync(SCREENSHOTS).filter((f) => f.endsWith('.png'));
  const present = new Set(files);

  const missing = [...expected].filter((f) => !present.has(f)).sort();
  const orphans = files.filter((f) => !expected.has(f) && !allowed.has(f)).sort();
  expect({ missing, orphans }).toEqual({ missing: [], orphans: [] });
});
