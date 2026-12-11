import { describe, expect, it } from 'vitest';
import { VIEWPORTS as WEB_VIEWPORTS } from '../../apps/web/src/catalog/viewports.js';
import { VIEWPORTS as SWEEP_VIEWPORTS } from '../catalog/viewports.js';

describe('catalog viewport presets', () => {
  it('are the same list in the catalog (apps/web) and in the Playwright sweep (e2e)', () => {
    expect(SWEEP_VIEWPORTS).toEqual(WEB_VIEWPORTS);
  });
});
