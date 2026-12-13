import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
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
    <App database={db} storageStatus={storageStatus} />
  </StrictMode>,
);
