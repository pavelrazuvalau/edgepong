# ADR-0004: React + Vite PWA, Capacitor for mobile

- **Status:** Accepted · 2026-11-28

## Context

Web comes first: scoreboard on a TV, spectator links without installation, scorer on a phone.
Android is needed now, iOS later without a Mac. Cryptography must be identical on all platforms.
Comparison: [01-stack.md](../01-stack.md) §3.

## Decision

React + Vite + TypeScript, Feature-Sliced Design architecture. PWA from day one (`vite-plugin-pwa`).
Android shell via Capacitor. The scoreboard is built as a separate lightweight `display.html` entry.

## Consequences

- ➕ One codebase and one WebCrypto implementation for Web, Android and (later) iOS.
- ➕ iOS is available immediately as a PWA; App Store via Capacitor and a macOS CI runner.
- ➕ The largest ecosystem and contributor pool.
- ➖ UI runs in a WebView rather than natively; not critical for the scorer and scoreboard.
- ➖ React app structure is held together by FSD conventions and the linter.

## Alternatives considered

Angular + Capacitor (closer to the author's experience, roughly equal once experience is weighed),
Svelte (lighter, smaller ecosystem), Expo (weak web), Flutter (heavy web).
