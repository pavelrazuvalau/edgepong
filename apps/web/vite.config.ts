import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const API_TARGET = 'http://localhost:3000';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      injectRegister: false, // registration is done by src/app/register-sw.ts behind the Trusted Types policy
      registerType: 'autoUpdate',
      strategies: 'generateSW',
      filename: 'sw.js',
      manifestFilename: 'manifest.webmanifest',
      manifest: {
        name: 'EdgePong',
        short_name: 'EdgePong',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#16375F',
        theme_color: '#16375F',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        inlineWorkboxRuntime: true, // importScripts() is a Trusted Types sink under our CSP
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/healthz/, /^\/readyz/, /^\/ws/, /^\/display/],
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env['APP_VERSION'] ?? '0.0.0+dev'),
  },
  server: {
    proxy: {
      '/api': API_TARGET,
      '/healthz': API_TARGET,
      '/readyz': API_TARGET,
      '/ws': { target: API_TARGET, ws: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        display: resolve(import.meta.dirname, 'display.html'),
      },
      // The scoreboard chunk keeps a stable `display-` prefix (checked: it must not contain React).
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'display' ? 'assets/display-[hash].js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
