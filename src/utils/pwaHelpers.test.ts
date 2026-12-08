import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isIOSUserAgent,
  isRunningStandalone,
  resolveInstallCtaMode,
  validateWebAppManifest,
  type PwaManifestShape,
} from './pwaHelpers.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');

test('isRunningStandalone detects display-mode standalone and iOS navigator.standalone', () => {
  assert.equal(
    isRunningStandalone({ matchMediaMatches: true, navigatorStandalone: false }),
    true
  );
  assert.equal(
    isRunningStandalone({ matchMediaMatches: false, navigatorStandalone: true }),
    true
  );
  assert.equal(
    isRunningStandalone({ matchMediaMatches: false, navigatorStandalone: false }),
    false
  );
});

test('isIOSUserAgent accurately distinguishes iOS devices from Android and desktop', () => {
  assert.equal(
    isIOSUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    ),
    true
  );
  assert.equal(
    isIOSUserAgent(
      'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    ),
    true
  );
  assert.equal(
    isIOSUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
    ),
    false
  );
  assert.equal(isIOSUserAgent(''), false);
});

test('resolveInstallCtaMode hides when installed, prefers native prompt, and falls back to iOS guide', () => {
  assert.equal(
    resolveInstallCtaMode({ isInstalled: true, hasDeferredPrompt: true, isIOS: true }),
    'hidden'
  );
  assert.equal(
    resolveInstallCtaMode({ isInstalled: false, hasDeferredPrompt: true, isIOS: false }),
    'native'
  );
  assert.equal(
    resolveInstallCtaMode({ isInstalled: false, hasDeferredPrompt: false, isIOS: true }),
    'ios'
  );
  assert.equal(
    resolveInstallCtaMode({ isInstalled: false, hasDeferredPrompt: false, isIOS: false }),
    'hidden'
  );
});

test('validateWebAppManifest passes on public/manifest.json and catches non-compliant manifests', () => {
  const manifestRaw = fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as PwaManifestShape;
  assert.deepEqual(validateWebAppManifest(manifest), []);

  const invalidErrors = validateWebAppManifest({
    short_name: 'WayTooLongShortName',
    display: 'browser',
    icons: [{ src: '/icon.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }],
  });
  assert.ok(invalidErrors.some((err) => err.includes('short_name')));
  assert.ok(invalidErrors.some((err) => err.includes('separate')));
  assert.ok(invalidErrors.some((err) => err.includes('512x512')));
});
