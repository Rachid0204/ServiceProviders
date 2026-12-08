import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  LEGACY_UNSCOPED_ADMIN_MAX_READS,
  computeSubscriptionPlanMaxReads,
  countActiveSubscriptions,
  getAdminModuleSubscriptionPlan,
} from './adminSubscriptionScope.ts';
import {
  CATEGORY_OG_DEFINITIONS,
  buildProviderOgMetaFromRecord,
  escapeHtmlAttr,
  injectOpenGraphMeta,
  isSocialCrawlerUserAgent,
  resolveCategoryOgMeta,
  resolveProviderOgMeta,
  resolveSafeOgImageUrl,
  serializeJsonLdSafely,
} from '../server/ogMeta.ts';
import { SERVICE_CATEGORIES } from './marketplace.ts';
import { CATEGORY_TO_SLUG } from '../app/routePaths.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');

test('Admin subscription scoping reduces /admin overview initial document reads by > 65%', () => {
  const overviewPlan = getAdminModuleSubscriptionPlan('overview', false);
  const overviewMaxReads = computeSubscriptionPlanMaxReads(overviewPlan);
  const reductionPct =
    ((LEGACY_UNSCOPED_ADMIN_MAX_READS - overviewMaxReads) / LEGACY_UNSCOPED_ADMIN_MAX_READS) * 100;

  assert.ok(
    reductionPct > 65,
    `Expected > 65% read reduction on /admin overview, got ${reductionPct.toFixed(1)}% (${overviewMaxReads} vs ${LEGACY_UNSCOPED_ADMIN_MAX_READS})`
  );
  assert.ok(
    countActiveSubscriptions(overviewPlan) <= 6,
    `Expected <= 6 active listeners on /admin overview, got ${countActiveSubscriptions(overviewPlan)}`
  );
  // Heavy non-overview collections must stay detached on overview
  assert.equal(overviewPlan.auditLogs.enabled, false);
  assert.equal(overviewPlan.bookings.enabled, false);
  assert.equal(overviewPlan.users.enabled, false);
  assert.equal(overviewPlan.disputes.enabled, false);
  assert.equal(overviewPlan.moderationReports.enabled, false);
  assert.equal(overviewPlan.providersMeta.enabled, false);
  assert.equal(overviewPlan.systemConfig.enabled, false);
});

test('Each AdminModuleId subscribes strictly to its own required collections and expands on search', () => {
  const financePlan = getAdminModuleSubscriptionPlan('finance', false);
  assert.equal(financePlan.topupRequests.enabled, true);
  assert.equal(financePlan.providerWallets.enabled, true);
  assert.equal(financePlan.walletLedger.enabled, true);
  assert.equal(financePlan.providerDocuments.enabled, false);
  assert.equal(financePlan.disputes.enabled, false);
  assert.equal(financePlan.auditLogs.enabled, false);

  const verificationsPlan = getAdminModuleSubscriptionPlan('verifications', false);
  assert.equal(verificationsPlan.providerDocuments.enabled, true);
  assert.equal(verificationsPlan.providersMeta.enabled, true);
  assert.equal(verificationsPlan.providerWallets.enabled, true);
  assert.equal(verificationsPlan.topupRequests.enabled, false);
  assert.equal(verificationsPlan.walletLedger.enabled, false);

  const settingsPlan = getAdminModuleSubscriptionPlan('settings', false);
  assert.equal(settingsPlan.systemConfig.enabled, true);
  assert.equal(countActiveSubscriptions(settingsPlan), 1);

  const auditPlan = getAdminModuleSubscriptionPlan('audit-logs', false);
  assert.equal(auditPlan.auditLogs.enabled, true);
  assert.equal(countActiveSubscriptions(auditPlan), 1);

  // Active global search hydrates searchable entities on demand
  const searchingSettings = getAdminModuleSubscriptionPlan('settings', true);
  assert.equal(searchingSettings.users.enabled, true);
  assert.equal(searchingSettings.leads.enabled, true);
  assert.equal(searchingSettings.topupRequests.enabled, true);
  assert.equal(searchingSettings.providerWallets.enabled, true);
});

test('index.html covers all 12 service categories in Schema.org JSON-LD and meta descriptions', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const jsonLdMatch = indexHtml.match(
    /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i
  );
  assert.ok(jsonLdMatch, 'Missing JSON-LD script block in index.html');
  const parsed = JSON.parse(jsonLdMatch[1]) as {
    '@graph'?: Array<{ '@type'?: string; serviceType?: string[] }>;
  };
  const businessNode = parsed['@graph']?.find(
    (node) => node['@type'] === 'HomeAndConstructionBusiness'
  );
  assert.ok(businessNode && Array.isArray(businessNode.serviceType));
  assert.equal(businessNode.serviceType.length, 12);

  for (const cat of SERVICE_CATEGORIES) {
    assert.ok(
      businessNode.serviceType.includes(cat),
      `Missing category "${cat}" in index.html Schema.org serviceType`
    );
    assert.ok(indexHtml.includes(cat), `Missing category "${cat}" in index.html metadata/body`);
  }
});

test('ogMeta detects WhatsApp and social crawlers while ignoring regular browsers', () => {
  assert.equal(isSocialCrawlerUserAgent('WhatsApp/2.23.20.0'), true);
  assert.equal(isSocialCrawlerUserAgent('facebookexternalhit/1.1'), true);
  assert.equal(isSocialCrawlerUserAgent('Twitterbot/1.0'), true);
  assert.equal(isSocialCrawlerUserAgent('LinkedInBot/1.0'), true);
  assert.equal(isSocialCrawlerUserAgent('TelegramBot (like TwitterBot)'), true);
  assert.equal(
    isSocialCrawlerUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
    ),
    false
  );
  assert.equal(isSocialCrawlerUserAgent(''), false);
});

test('ogMeta resolves all 12 service categories and aliases cleanly', () => {
  assert.equal(Object.keys(CATEGORY_OG_DEFINITIONS).length, 12);
  for (const cat of SERVICE_CATEGORIES) {
    const slug = CATEGORY_TO_SLUG[cat];
    const meta = resolveCategoryOgMeta(slug, 'https://servicepro-one.vercel.app');
    assert.ok(meta, `Expected OG meta for category slug "${slug}"`);
    assert.ok(meta.title.includes("Moul L'Khedma"));
    assert.equal(meta.canonicalUrl, `https://servicepro-one.vercel.app/services/${slug}`);
    assert.ok(meta.imageUrl.startsWith('https://servicepro-one.vercel.app/'));
  }
  // French alias support
  const frAlias = resolveCategoryOgMeta('plomberie', 'https://servicepro-one.vercel.app');
  assert.ok(frAlias);
  assert.equal(frAlias.canonicalUrl, 'https://servicepro-one.vercel.app/services/plumbing');
  assert.equal(resolveCategoryOgMeta('unknown-trade'), null);
});

test('ogMeta builds provider-specific OpenGraph tags and safely escapes untrusted characters', async () => {
  const baseHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  // Seeded fallback resolution when Firestore is unavailable
  const seededMeta = await resolveProviderOgMeta(
    'maalem-driss-casa',
    'https://servicepro-one.vercel.app',
    async () => null
  );
  assert.ok(seededMeta.title.includes('Maâlem Driss Berrada'));
  assert.ok(seededMeta.title.includes('Plomberie'));
  assert.ok(seededMeta.description.includes('Maârif'));
  assert.equal(seededMeta.ogType, 'profile');
  assert.ok(seededMeta.imageUrl.includes('service_plumbing_repair'));

  const renderedHtml = injectOpenGraphMeta(baseHtml, seededMeta);
  assert.ok(renderedHtml.includes('property="og:type" content="profile"'));
  assert.ok(renderedHtml.includes('Maâlem Driss Berrada'));
  assert.ok(renderedHtml.includes('service_plumbing_repair'));

  // XSS safety check on untrusted provider fields & malicious image URLs
  const evilMeta = buildProviderOgMetaFromRecord(
    {
      id: 'evil-1',
      fullNameFr: 'Maâlem "><script>alert(1)</script>',
      category: 'Plomberie',
      city: 'Casablanca',
      bioFr: 'Bio </script><img src=x onerror=alert(1)>',
      imageUrl: 'javascript:alert(1)',
    },
    'https://servicepro-one.vercel.app'
  );
  assert.ok(evilMeta.imageUrl.startsWith('https://servicepro-one.vercel.app/src/assets/images/'));
  assert.equal(
    resolveSafeOgImageUrl('data:text/html,<script>alert(1)</script>', 'https://example.com'),
    'https://example.com/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg'
  );

  const safeHtml = injectOpenGraphMeta(baseHtml, evilMeta);
  assert.equal(safeHtml.includes('<script>alert(1)</script>'), false);
  assert.equal(safeHtml.includes('<img src=x'), false);
  assert.ok(safeHtml.includes('&lt;script&gt;'));
  assert.ok(escapeHtmlAttr('"x"').includes('&quot;'));
  assert.equal(serializeJsonLdSafely({ x: '</script>' }).includes('</script>'), false);
});
