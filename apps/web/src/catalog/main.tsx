import '../shared/security/zod-config';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './catalog.css';
import '../shared/ui/fonts';
import { MotionProvider } from '../shared/ui/motion';
import { ELO_DURATION_MS, SAVE_TO_ELO_MS, storyDurationMs } from '../widgets/match-summary';
import { CatalogApp } from './catalog-app';
import { allStories } from './registry';

// The component catalog: a separate Vite entry (catalog.html), never part of the production build.
// The summary's lengths let the e2e drive the page clock instead of waiting on real time.
window.__CATALOG__ = {
  ids: allStories().map((s) => s.id),
  summary: {
    storyMs: Array.from({ length: 8 }, (_, games) => storyDurationMs({ games, winner: true })),
    saveToEloMs: SAVE_TO_ELO_MS,
    eloMs: ELO_DURATION_MS,
  },
};

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing');
createRoot(root).render(
  <StrictMode>
    <MotionProvider>
      <CatalogApp search={window.location.search} hash={window.location.hash} />
    </MotionProvider>
  </StrictMode>,
);
