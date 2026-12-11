/** The catalog viewport presets (spec §4.5); the same list as apps/web/src/catalog/viewports.ts. */
export const VIEWPORTS = [
  { name: 'phone-s', width: 320, height: 640 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'phone-land', width: 844, height: 390 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'tablet-land', width: 1180, height: 820 },
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tv', width: 1920, height: 1080 },
] as const;
