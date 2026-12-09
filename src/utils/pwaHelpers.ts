export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaManifestIcon {
  src?: string;
  sizes?: string;
  type?: string;
  purpose?: string;
}

export interface PwaManifestShape {
  id?: string;
  name?: string;
  short_name?: string;
  description?: string;
  start_url?: string;
  scope?: string;
  display?: string;
  theme_color?: string;
  background_color?: string;
  icons?: PwaManifestIcon[];
}

export function isRunningStandalone(params?: {
  matchMediaMatches?: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  if (params) {
    return Boolean(params.matchMediaMatches || params.navigatorStandalone);
  }
  if (typeof window === 'undefined') {
    return false;
  }
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(mediaMatch || iosStandalone);
}

export function isIOSUserAgent(userAgent?: string): boolean {
  const ua = (
    userAgent ??
    (typeof window !== 'undefined' ? window.navigator.userAgent : '')
  ).toLowerCase();
  if (!ua) {
    return false;
  }
  return /iphone|ipad|ipod/.test(ua);
}

export type PwaInstallCtaMode = 'hidden' | 'native' | 'ios';

export function resolveInstallCtaMode(params: {
  isInstalled: boolean;
  hasDeferredPrompt: boolean;
  isIOS: boolean;
}): PwaInstallCtaMode {
  if (params.isInstalled) {
    return 'hidden';
  }
  if (params.hasDeferredPrompt) {
    return 'native';
  }
  if (params.isIOS) {
    return 'ios';
  }
  return 'hidden';
}

export function validateWebAppManifest(manifest: PwaManifestShape): string[] {
  const errors: string[] = [];

  if (!manifest.id || !manifest.id.trim()) {
    errors.push('Manifest is missing required "id" field.');
  }
  if (!manifest.name || !manifest.name.trim()) {
    errors.push('Manifest is missing required "name" field.');
  }
  if (!manifest.short_name || !manifest.short_name.trim()) {
    errors.push('Manifest is missing required "short_name" field.');
  } else if (manifest.short_name.trim().length > 12) {
    errors.push(
      `Manifest "short_name" must be <= 12 characters (got ${manifest.short_name.trim().length}).`
    );
  }
  if (!manifest.start_url || !manifest.start_url.startsWith('/')) {
    errors.push('Manifest "start_url" must be a root-relative path.');
  }
  if (!manifest.scope || !manifest.scope.startsWith('/')) {
    errors.push('Manifest "scope" must be a root-relative path.');
  }
  if (manifest.display !== 'standalone' && manifest.display !== 'fullscreen') {
    errors.push('Manifest "display" must be "standalone" or "fullscreen".');
  }
  if (!manifest.theme_color) {
    errors.push('Manifest is missing "theme_color".');
  }
  if (!manifest.background_color) {
    errors.push('Manifest is missing "background_color".');
  }

  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const has192 = icons.some(
    (icon) => icon.sizes === '192x192' && icon.type === 'image/png' && icon.purpose === 'any'
  );
  const has512 = icons.some(
    (icon) => icon.sizes === '512x512' && icon.type === 'image/png' && icon.purpose === 'any'
  );
  const hasMaskable = icons.some(
    (icon) => icon.sizes === '512x512' && icon.type === 'image/png' && icon.purpose === 'maskable'
  );
  const hasCombinedAnyMaskable = icons.some((icon) => icon.purpose === 'any maskable');

  if (!has192) {
    errors.push('Manifest must include a 192x192 PNG icon with purpose "any".');
  }
  if (!has512) {
    errors.push('Manifest must include a 512x512 PNG icon with purpose "any".');
  }
  if (!hasMaskable) {
    errors.push('Manifest must include a dedicated 512x512 PNG icon with purpose "maskable".');
  }
  if (hasCombinedAnyMaskable) {
    errors.push('Manifest must keep "any" and "maskable" icon purposes separate.');
  }

  return errors;
}

export interface ServiceWorkerUpdateTarget {
  installing?: unknown;
  update: () => Promise<unknown>;
}

/**
 * Safely checks whether the service worker script is reachable before calling
 * `registration.update()`, swallowing transient network / server-restart errors
 * so periodic background checks never trigger unhandled rejections.
 */
export async function checkServiceWorkerUpdate(params: {
  swUrl: string;
  registration: ServiceWorkerUpdateTarget;
  isOnline?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  const { swUrl, registration, isOnline = true, fetchImpl } = params;
  if (!isOnline || registration.installing) {
    return false;
  }

  const fetcher = fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetcher) {
    return false;
  }

  try {
    const response = await fetcher(swUrl, {
      cache: 'no-store',
      headers: {
        cache: 'no-store',
        'cache-control': 'no-cache',
      },
    });
    if (response.status !== 200 || response.redirected) {
      return false;
    }
    await registration.update();
    return true;
  } catch {
    // Transient offline state, container cold-start, or dev server restart: retry on next cycle
    return false;
  }
}

