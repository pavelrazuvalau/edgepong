import { resolve } from 'node:path';
import { defineConfig, type PluginOption } from 'vite';
import appConfig from './vite.config.js';

// The component catalog (spec §10): its own entry and output, never part of the production build (vite.config.ts
// keeps only index and display; scripts/check-build-output.mjs fails on any catalog file in dist/).
// No PWA plugin: the catalog has no service worker or manifest.

const isPwa = (plugin: PluginOption): boolean =>
  typeof plugin === 'object' &&
  plugin !== null &&
  'name' in plugin &&
  plugin.name.startsWith('vite-plugin-pwa');

const appPlugins = (appConfig.plugins ?? []).flat();
const plugins = appPlugins.filter((p) => !isPwa(p));
if (plugins.length === appPlugins.length) {
  throw new Error(
    'vite.catalog.config: the PWA plugin was not found in vite.config.ts; update isPwa',
  );
}

export default defineConfig({
  ...appConfig,
  plugins,
  build: {
    outDir: 'dist-catalog',
    emptyOutDir: true,
    rollupOptions: {
      input: { catalog: resolve(import.meta.dirname, 'catalog.html') },
    },
  },
});
