import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';
import { getInitialPreferredLanguage, loadUiCopy } from './i18n/uiCopy.ts';
import { registerMarketplaceServiceWorker } from './utils/registerPwa.ts';

registerMarketplaceServiceWorker();

// Preload ONLY the user's active language dictionary chunk before hydrating React (AUD-P2-03).
const initialLang = getInitialPreferredLanguage();

void loadUiCopy(initialLang).finally(() => {
  // Mount BrowserRouter exactly once at the application root (Spec §2B).
  createRoot(document.getElementById('root')!).render(
    <BrowserRouter>
      <App />
    </BrowserRouter>
  );
});
