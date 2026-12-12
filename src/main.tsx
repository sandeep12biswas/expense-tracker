import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { db } from './db/schema';
import { initLocalData } from './db/startup';
import './index.css';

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
