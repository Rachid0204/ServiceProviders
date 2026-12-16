import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = import.meta.dirname;
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const vercelJsonRaw = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
const vercelConfig = JSON.parse(vercelJsonRaw) as {
  buildCommand?: string;
  rewrites?: Array<{ source: string; destination: string }>;
  headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  outputDirectory?: string;
};

test('Vercel SPA rewrites, immutable asset caching, and security headers are configured in vercel.json', () => {
  assert.equal(vercelConfig.outputDirectory, 'dist');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const buildScriptMatch = vercelConfig.buildCommand?.match(/^npm run ([a-zA-Z0-9:_-]+)$/);
  if (buildScriptMatch) {
    assert.ok(
      pkgJson.scripts?.[buildScriptMatch[1]],
      `package.json is missing script "${buildScriptMatch[1]}" referenced by vercel.json buildCommand`
    );
  }
  assert.ok(Array.isArray(vercelConfig.rewrites) && vercelConfig.rewrites.length >= 1);
  const spaRewrite = vercelConfig.rewrites.find((r) => r.destination === '/index.html');
  assert.ok(spaRewrite, 'Missing SPA catch-all rewrite to /index.html');
  assert.ok(spaRewrite.source.includes('api/'));
  assert.ok(spaRewrite.source.includes('assets/'));
  assert.ok(spaRewrite.source.includes('robots'));
  assert.ok(spaRewrite.source.includes('sitemap'));

  const allHeaderEntries = (vercelConfig.headers ?? []).flatMap((h) => h.headers);
  assert.ok(
    allHeaderEntries.some(
      (h) => h.key === 'Cache-Control' && h.value.includes('immutable')
    ),
    'Missing immutable Cache-Control header for hashed Vite assets'
  );
  assert.ok(
    allHeaderEntries.some((h) => h.key === 'X-Content-Type-Options' && h.value === 'nosniff')
  );
  assert.ok(allHeaderEntries.some((h) => h.key === 'X-Frame-Options' && h.value === 'DENY'));
});

test('index.html has non-empty pre-rendered SEO shell, WhatsApp/OG link previews, JSON-LD, &display=swap fonts, and no render-blocking Leaflet CSS', () => {
  // Google Fonts uses &display=swap to prevent invisible text on slow mobile connections
  assert.ok(indexHtml.includes('fonts.googleapis.com'));
  assert.ok(indexHtml.includes('display=swap'));
  assert.equal(indexHtml.includes('Tajawal'), false, 'Redundant Tajawal font should remain trimmed');

  // Render-blocking Leaflet CDN stylesheet must not be in <head>
  assert.equal(indexHtml.includes('unpkg.com/leaflet'), false);

  // Open Graph, Twitter Card, canonical, favicon, and Schema.org JSON-LD
  assert.ok(indexHtml.includes('property="og:image"'));
  assert.ok(indexHtml.includes('property="og:title"'));
  assert.ok(indexHtml.includes('property="og:description"'));
  assert.ok(indexHtml.includes('property="og:locale" content="fr_MA"'));
  assert.ok(indexHtml.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(indexHtml.includes('name="twitter:image"'));
  assert.ok(indexHtml.includes('rel="canonical"'));
  assert.ok(indexHtml.includes('type="application/ld+json"'));
  assert.equal(
    indexHtml.includes('rel="preload"'),
    false,
    'index.html must not unconditionally preload the hero JPEG on non-home routes'
  );
  assert.equal(
    indexHtml.toLowerCase().includes('séquestre cmi'),
    false,
    'index.html must not contain outdated séquestre CMI claims'
  );

  // Non-empty pre-rendered shell inside <div id="root">
  const rootMatch = indexHtml.match(/<div id="root">([\s\S]*?)<\/div>\s*<script/);
  assert.ok(rootMatch && rootMatch[1].trim().length > 200, 'Expected non-empty pre-rendered HTML shell in #root');
  assert.ok(rootMatch[1].includes('<h1'));
});

test('Static SEO assets (robots.txt, sitemap.xml, favicon.svg) exist and protect /admin', () => {
  const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
  const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
  const favicon = fs.readFileSync(path.join(ROOT, 'public/favicon.svg'), 'utf8');

  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Sitemap:'));
  assert.ok(sitemap.includes('<urlset'));
  assert.ok(favicon.includes('<svg'));
});

test('Marketplace JPEG images include all 6 category assets optimized under 200 KB each for fast mobile connections', () => {
  const imgDir = path.join(ROOT, 'src/assets/images');
  const files = fs.readdirSync(imgDir).filter((f) => f.endsWith('.jpg'));
  assert.ok(files.length >= 7, `Expected at least 7 optimized JPEGs (hero + 6 categories), got ${files.length}`);
  for (const requiredImg of [
    'hero_moroccan_craftsman_1794980476857.jpg',
    'service_plumbing_repair_1794980477189.jpg',
    'service_electrical_smart_1794980478001.jpg',
    'service_home_painting_1794980476260.jpg',
    'service_ac_hvac.jpg',
    'service_tutoring.jpg',
    'service_home_cleaning.jpg',
  ]) {
    assert.ok(files.includes(requiredImg), `Missing required category/hero image: ${requiredImg}`);
  }
  for (const file of files) {
    const bytes = fs.statSync(path.join(imgDir, file)).size;
    assert.ok(
      bytes <= 200 * 1024,
      `Expected ${file} to be <= 200 KB for mobile performance, got ${Math.round(bytes / 1024)} KB`
    );
  }

  const distImgDir = path.join(ROOT, 'dist/src/assets/images');
  if (fs.existsSync(distImgDir)) {
    let totalJpg = 0;
    let totalWebp = 0;
    for (const file of files) {
      const jpgPath = path.join(distImgDir, file);
      const webpPath = path.join(distImgDir, file.replace(/\.jpg$/i, '.webp'));
      assert.equal(fs.existsSync(webpPath), true, `Missing build-generated WebP asset: ${webpPath}`);
      const header = fs.readFileSync(webpPath).subarray(0, 12);
      assert.equal(header.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(header.subarray(8, 12).toString('ascii'), 'WEBP');
      totalJpg += fs.statSync(jpgPath).size;
      totalWebp += fs.statSync(webpPath).size;
    }
    assert.ok(
      totalWebp < totalJpg,
      `Expected built WebP bundle (${totalWebp} B) to be smaller than JPEG bundle (${totalJpg} B)`
    );
  }
});

test('Public FR/AR translations contain zero internal database, auth, or schema developer jargon', () => {
  const translationsSource = fs.readFileSync(path.join(ROOT, 'src/i18n/translations.ts'), 'utf8');
  for (const forbidden of [
    'users/{uid}',
    'providers/{uid}',
    'serviceproviders-530c4',
    'Firebase Auth',
    'hourlyRateMAD',
    'fixedVisitFeeMAD',
    'isAvailableNow',
    'chats/{bookingId}/messages',
    '(pending)',
    '(in_progress)',
    '(completed)',
  ]) {
    assert.equal(
      translationsSource.includes(forbidden),
      false,
      `Developer jargon "${forbidden}" must not appear in src/i18n/translations.ts`
    );
  }
});

test('Auth isolation: fake local preview, demo bookings, and provider impersonation switcher are permanently removed', () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src/components/BookingsDashboard.tsx')),
    false,
    'Legacy BookingsDashboard.tsx with provider impersonation dropdown must not exist'
  );
  const authHook = fs.readFileSync(path.join(ROOT, 'src/hooks/useMarketplaceAuth.ts'), 'utf8');
  const bookingsHook = fs.readFileSync(path.join(ROOT, 'src/hooks/useBookings.ts'), 'utf8');
  assert.equal(authHook.includes('local-user-preview'), false);
  assert.equal(bookingsHook.includes('INITIAL_DEMO_BOOKINGS'), false);
  assert.equal(bookingsHook.includes('INITIAL_DEMO_CHATS'), false);
});

test('Built dist/index.html does not modulepreload lazy routes, dashboards, Leaflet map, or modals upfront', () => {
  const builtIndexPath = path.join(ROOT, 'dist/index.html');
  if (!fs.existsSync(builtIndexPath)) {
    return; // Verified during full build test pipeline
  }
  const builtHtml = fs.readFileSync(builtIndexPath, 'utf8');
  const preloadTags = builtHtml.match(/<link rel="modulepreload"[^>]*>/g) || [];
  const preloadJoined = preloadTags.join('\n');

  for (const forbidden of [
    'AdminRoute',
    'route-admin',
    'ClientDashboard',
    'ProviderDashboard',
    'ProfileSettingsView',
    'VerifyEmailView',
    'PostJobModal',
    'AuthModal',
    'ProviderMap',
    'vendor-leaflet',
    'BookingModal',
    'ProviderDetailModal',
    'ChatDrawerModal',
    'ReviewModal',
    'BookingLifecycleModals',
    'OnboardingModal',
    'MessagesInboxPage',
    'NotificationsPage',
    'DisputesPage',
    'AdminKycReviewSection',
    'AdminDisputesModerationSection',
  ]) {
    assert.equal(
      preloadJoined.includes(forbidden),
      false,
      `Lazy chunk "${forbidden}" must not be modulepreloaded upfront in dist/index.html`
    );
  }
});

test('Phase 7 Production Hardening: HSTS header, 12-category sitemap, private route robots disallow, and CI workflow', () => {
  const allHeaderEntries = (vercelConfig.headers ?? []).flatMap((h) => h.headers);
  assert.ok(
    allHeaderEntries.some(
      (h) => h.key === 'Strict-Transport-Security' && h.value.includes('max-age=')
    ),
    'Missing HSTS header in vercel.json'
  );

  const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
  for (const privatePath of ['/admin', '/dashboard', '/provider', '/messages', '/notifications', '/disputes']) {
    assert.ok(robots.includes(`Disallow: ${privatePath}`), `Missing robots.txt disallow for ${privatePath}`);
  }

  const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
  for (const slug of [
    '/services/plumbing',
    '/services/electricity',
    '/services/painting',
    '/services/tutoring',
    '/services/cleaning',
    '/services/hvac',
    '/services/carpentry',
    '/services/locksmith',
    '/services/appliance-repair',
    '/services/gardening',
    '/services/moving',
    '/services/masonry',
    '/terms',
    '/privacy',
  ]) {
    assert.ok(sitemap.includes(slug), `Missing ${slug} in public/sitemap.xml`);
  }

  const ciWorkflowPath = path.join(ROOT, '.github/workflows/ci.yml');
  assert.ok(fs.existsSync(ciWorkflowPath), 'Missing .github/workflows/ci.yml quality gate');
  const ciContent = fs.readFileSync(ciWorkflowPath, 'utf8');
  assert.ok(ciContent.includes('npm run lint'));
  assert.ok(ciContent.includes('check-i18n.mjs'));
  assert.ok(ciContent.includes('npm run lint:rules'));
  assert.ok(ciContent.includes('npm run build'));
  assert.ok(ciContent.includes('npm test'));
});

test('AUD-012: Firebase auto-deploy workflow watches and deploys storage.rules alongside Firestore rules and indexes', () => {
  const firebaseDeployPath = path.join(ROOT, '.github/workflows/firebase-deploy.yml');
  assert.ok(fs.existsSync(firebaseDeployPath), 'Missing .github/workflows/firebase-deploy.yml');
  const deployYaml = fs.readFileSync(firebaseDeployPath, 'utf8');

  assert.ok(deployYaml.includes("'storage.rules'"), 'firebase-deploy.yml must trigger on storage.rules changes');
  assert.ok(deployYaml.includes("'firestore,storage'"), 'firebase-deploy.yml default target must include storage');
  assert.ok(deployYaml.includes('npm run lint:rules'), 'firebase-deploy.yml must lint rules before deploy');

  const firebaseJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')
  ) as { storage?: { rules?: string } };
  assert.equal(firebaseJson.storage?.rules, 'storage.rules');
  assert.ok(fs.existsSync(path.join(ROOT, 'storage.rules')), 'storage.rules file must exist');
});

test('AUD-014: Duplicate legacy modals remain retired, Express WhatsApp Lead-Alert server is active, and ProviderDashboard stays modularized', () => {
  for (const retiredPath of [
    'serverAuth.ts',
    'src/components/ChatDrawerModal.tsx',
    'src/components/ProviderDetailModal.tsx',
  ]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, retiredPath)),
      false,
      `Retired file "${retiredPath}" must not exist`
    );
  }

  const serverPath = path.join(ROOT, 'server.ts');
  assert.ok(fs.existsSync(serverPath), 'Active Express server.ts must exist for /api/whatsapp/* routes');
  const serverSource = fs.readFileSync(serverPath, 'utf8');
  assert.ok(serverSource.includes('/api/whatsapp/status'));
  assert.ok(serverSource.includes('/api/whatsapp/lead-alerts'));
  assert.ok(serverSource.includes('/api/whatsapp/test-alert'));

  const dashboardsDir = path.join(ROOT, 'src/components/dashboards');
  const providerModules = fs
    .readdirSync(dashboardsDir)
    .filter((f) => f.startsWith('Provider') && f.endsWith('.tsx'));
  assert.ok(providerModules.length >= 9, 'Expected modularized Provider dashboard tab files');
  for (const modFile of providerModules) {
    const lineCount = fs.readFileSync(path.join(dashboardsDir, modFile), 'utf8').split('\n').length;
    assert.ok(
      lineCount < 800,
      `AUD-014: Expected ${modFile} to stay < 800 lines, got ${lineCount} lines`
    );
  }
});

test('AUD-019 & AUD-021: proposals COLLECTION_GROUP composite index (Enterprise Edition safe) and headless Chromium smoke E2E script are configured in CI', () => {
  const indexesJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'firestore.indexes.json'), 'utf8')
  ) as {
    indexes?: Array<{
      collectionGroup: string;
      queryScope: string;
      fields: Array<{ fieldPath: string; order?: string }>;
    }>;
    fieldOverrides?: Array<unknown>;
  };
  assert.equal(
    (indexesJson.fieldOverrides || []).length,
    0,
    'Firestore Enterprise Edition rejects fieldOverrides during firebase deploy; keep fieldOverrides empty'
  );
  const proposalCompositeIndex = (indexesJson.indexes || []).find(
    (idx) =>
      idx.collectionGroup === 'proposals' &&
      idx.queryScope === 'COLLECTION_GROUP' &&
      idx.fields.some((f) => f.fieldPath === 'providerId')
  );
  assert.ok(
    proposalCompositeIndex,
    'Missing proposals COLLECTION_GROUP composite index for providerId in firestore.indexes.json'
  );

  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/e2e-smoke.mjs')), 'Missing scripts/e2e-smoke.mjs');
  const ciContent = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  assert.ok(ciContent.includes('npm run test:e2e'), 'CI workflow must execute npm run test:e2e');
});

test('All local TypeScript imports, exports, dynamic imports, and Vitest mocks explicitly include .ts or .tsx extensions (lint:check)', async () => {
  const os = await import('node:os');
  const { auditTsImportExtensions } = await import('./scripts/check-ts-extensions.mjs');

  const srcResult = auditTsImportExtensions(ROOT, ['src']);
  assert.ok(srcResult.filesScanned >= 195, `Expected src scan to cover all src files including src/pages/public (got ${srcResult.filesScanned})`);
  assert.ok(srcResult.checkedImports >= 950, `Expected src scan to audit explicit .ts/.tsx imports (got ${srcResult.checkedImports})`);
  assert.deepEqual(srcResult.violations, []);

  const liveResult = auditTsImportExtensions(ROOT);
  assert.ok(liveResult.filesScanned >= 200, 'Expected check-ts-extensions to scan all workspace TS files');
  assert.deepEqual(
    liveResult.violations,
    [],
    `Found extensionless local TypeScript imports:\n${liveResult.violations
      .map((v: { file: string; line: number; specifier: string; expected: string }) => `${v.file}:${v.line} ${v.specifier} -> ${v.expected}`)
      .join('\n')}`
  );

  // Verify negative-case detection on a temporary fixture including a nested pages/public directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-ext-check-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src/pages/public'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src/helper.ts'), 'export const x = 1;\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'src/Widget.tsx'), 'export const Widget = () => null;\n', 'utf8');
    fs.writeFileSync(
      path.join(tmpDir, 'src/pages/public/Landing.tsx'),
      "import { x } from '../../helper';\nimport { Widget } from '../../Widget';\nexport { x, Widget };\n",
      'utf8'
    );
    const badResult = auditTsImportExtensions(tmpDir, ['src']);
    assert.equal(badResult.violations.length, 2);
    assert.equal(badResult.violations[0].expected, '../../helper.ts');
    assert.equal(badResult.violations[1].expected, '../../Widget.tsx');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('package.json build/lint scripts align with tsconfig.json allowImportingTsExtensions, lint:check, and Vite alias config', () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const tsConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'tsconfig.json'), 'utf8')) as {
    compilerOptions?: {
      moduleResolution?: string;
      allowImportingTsExtensions?: boolean;
      noEmit?: boolean;
      types?: string[];
      paths?: Record<string, string[]>;
    };
  };
  const viteConfigSource = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');

  assert.equal(tsConfig.compilerOptions?.moduleResolution, 'bundler');
  assert.equal(tsConfig.compilerOptions?.allowImportingTsExtensions, true);
  assert.equal(tsConfig.compilerOptions?.noEmit, true);
  assert.ok(tsConfig.compilerOptions?.types?.includes('vite/client'));
  assert.ok(tsConfig.compilerOptions?.types?.includes('node'));
  assert.deepEqual(tsConfig.compilerOptions?.paths?.['@/*'], ['./*']);
  assert.ok(viteConfigSource.includes("'@': path.resolve(rootDir, '.')"));

  assert.equal(pkgJson.scripts?.['lint:check'], 'node scripts/check-ts-extensions.mjs src');
  assert.ok(pkgJson.scripts?.lint?.includes('npm run lint:check'));

  for (const scriptName of ['typecheck', 'build', 'build:client', 'lint'] as const) {
    const cmd = pkgJson.scripts?.[scriptName] || '';
    assert.ok(
      cmd.includes('tsc --noEmit --allowImportingTsExtensions -p tsconfig.json'),
      `package.json script "${scriptName}" must run "tsc --noEmit --allowImportingTsExtensions -p tsconfig.json" (got "${cmd}")`
    );
  }
  for (const buildScript of ['build', 'build:client'] as const) {
    const cmd = pkgJson.scripts?.[buildScript] || '';
    assert.ok(
      cmd.indexOf('tsc --noEmit') !== -1 && cmd.indexOf('tsc --noEmit') < cmd.indexOf('vite build'),
      `package.json script "${buildScript}" must run "tsc --noEmit" before "vite build" (got "${cmd}")`
    );
  }
});

test('PWA compliance: manifest.json, PNG icons, iOS meta tags, VitePWA config, and Vercel SW/manifest headers are configured', () => {
  const manifestPath = path.join(ROOT, 'public/manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'Missing public/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    id?: string;
    name?: string;
    short_name?: string;
    start_url?: string;
    scope?: string;
    display?: string;
    theme_color?: string;
    background_color?: string;
    icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };

  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.short_name && manifest.short_name.length <= 12);
  assert.equal(manifest.theme_color, '#047857');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);

  for (const iconFile of [
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
    'public/apple-touch-icon.png',
  ]) {
    const absIcon = path.join(ROOT, iconFile);
    assert.equal(fs.existsSync(absIcon), true, `Missing required PWA PNG icon: ${iconFile}`);
    const header = fs.readFileSync(absIcon).subarray(0, 8);
    assert.deepEqual(
      [...header],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      `Expected valid PNG signature for ${iconFile}`
    );
  }

  assert.ok(indexHtml.includes('rel="apple-touch-icon" href="/apple-touch-icon.png"'));
  assert.ok(indexHtml.includes('name="apple-mobile-web-app-capable" content="yes"'));
  assert.ok(indexHtml.includes('name="mobile-web-app-capable" content="yes"'));

  const viteConfigSource = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.ok(viteConfigSource.includes('VitePWA('));
  assert.ok(viteConfigSource.includes("manifestFilename: 'manifest.json'"));
  assert.ok(viteConfigSource.includes('devOptions:'));

  const spaRewrite = vercelConfig.rewrites?.find((r) => r.destination === '/index.html');
  assert.ok(spaRewrite?.source.includes('manifest\\.json'));
  assert.ok(spaRewrite?.source.includes('sw\\.js'));

  const distDir = path.join(ROOT, 'dist');
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    assert.equal(fs.existsSync(path.join(distDir, 'manifest.json')), true, 'Missing dist/manifest.json');
    assert.equal(fs.existsSync(path.join(distDir, 'sw.js')), true, 'Missing dist/sw.js');
    const builtHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    assert.ok(
      builtHtml.includes('rel="manifest" href="/manifest.json"'),
      'Expected built dist/index.html to link /manifest.json'
    );
  }
});

test('Phase 5: Vercel serverless function bundles index.html for OG metadata injection', () => {
  const rawVercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
    functions?: Record<string, { includeFiles?: string }>;
  };
  assert.equal(
    rawVercel.functions?.['api/[...route].ts']?.includeFiles,
    'index.html',
    'vercel.json must bundle index.html inside api/[...route].ts'
  );
});


