import '../shared/security/zod-config';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './catalog.css';
import '../shared/ui/fonts';
import { MotionProvider } from '../shared/ui/motion';
import { CatalogApp } from './catalog-app';
import { allStories } from './registry';

// The component catalog: a separate Vite entry (catalog.html), never part of the production build.
window.__CATALOG__ = { ids: allStories().map((s) => s.id) };

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing');
createRoot(root).render(
  <StrictMode>
    <MotionProvider>
      <CatalogApp search={window.location.search} />
    </MotionProvider>
  </StrictMode>,
);
