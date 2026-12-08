import { registerSW } from 'virtual:pwa-register';

let pwaRegistered = false;

/**
 * Registers the VitePWA-generated service worker once on browser startup.
 * Automatically updates cached static assets when a new deployment is published.
 */
export function registerMarketplaceServiceWorker(): void {
  if (pwaRegistered || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  pwaRegistered = true;

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) {
        return;
      }
      // Periodically check for updated static asset precaches (hourly)
      window.setInterval(() => {
        if (navigator.onLine) {
          void registration.update();
        }
      }, 60 * 60 * 1000);
    },
    onRegisterError(error) {
      console.warn('[PWA] Service worker registration failed:', error);
    },
  });
}
