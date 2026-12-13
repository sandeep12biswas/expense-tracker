import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { db } from './db/schema';
import { initLocalData } from './db/startup';
import 'virtual:brand-fonts';
import './index.css';
// After the tokens, so the brand palette and fonts override them (US-007).
import 'virtual:brand.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element #root not found');
}

const storageStatus = initLocalData(db);

createRoot(root).render(
  <StrictMode>
    {/* BASE_URL is /<repo>/ on GitHub Pages and / elsewhere (US-002). */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App database={db} storageStatus={storageStatus} />
    </BrowserRouter>
  </StrictMode>,
);
