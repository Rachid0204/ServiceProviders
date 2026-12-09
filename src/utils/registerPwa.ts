import { registerSW } from 'virtual:pwa-register';
import { checkServiceWorkerUpdate } from './pwaHelpers.ts';

let pwaRegistered = false;

const SW_UPDATE_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Registers the VitePWA-generated service worker once on browser startup.
 * Automatically updates cached static assets when a new deployment is published,
 * while safely ignoring transient network or dev-server restart errors.
 */
export function registerMarketplaceServiceWorker(): void {
  if (pwaRegistered || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  pwaRegistered = true;

  registerSW({
    immediate: true,
    onRegisteredSW(swUrl, registration) {
      if (!registration || !swUrl) {
        return;
      }
      // Periodically check for updated static asset precaches (hourly) with safe preflight + error handling
      window.setInterval(() => {
        void checkServiceWorkerUpdate({
          swUrl,
          registration,
          isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
        });
      }, SW_UPDATE_INTERVAL_MS);
    },
    onRegisterError() {
      // Transient SW registration errors (e.g., private browsing or preview restart) should not surface as app errors
    },
  });
}
