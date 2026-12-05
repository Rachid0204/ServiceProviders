import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build14DayLeadsVsUnlocksTrend,
  buildAdminCinWhatsAppUrl,
  buildAdminSosNudgeWhatsAppUrl,
  buildCityTradeSupplyDemand,
  canAccessAdminModule,
  canPerformAdminAction,
  computeAdminOverviewKpis,
  computeAdminSlaAlerts,
  formatWalletLedgerCsv,
  getAllowedAdminModules,
  normalizeAdminRole,
  runAdminGlobalQuickSearch,
} from './adminDashboardHelpers.ts';
import { ADMIN_COPY } from '../i18n/adminCopy.ts';
import type {
  LeadRecord,
  ProviderWallet,
  TopupRequest,
  WalletLedgerEntry,
} from '../types/wallet.ts';
import type {
  ProviderKycDocumentRecord,
  UserProfileRecord,
  VettedProvider,
} from './marketplace.ts';

const NOW_MS = Date.parse('2026-06-15T12:00:00.000Z');

function makeProvider(overrides: Partial<VettedProvider> = {}): VettedProvider {
  return {
    uid: 'prov-1',
    id: 'prov-1',
    fullNameFr: 'Maâlem Youssef El Amrani',
    fullNameAr: 'المعلم يوسف العمراني',
    category: 'Plomberie',
    bioFr: 'Plombier expérimenté',
    bioAr: 'سباك محترف',
    hourlyRateMAD: 120,
    fixedVisitFeeMAD: 50,
    experienceYears: 8,
    skills: ['Fuites'],
    skillsAr: ['تسربات'],
    portfolioImages: [],
    ratingAvg: 4.9,
    reviewCount: 14,
    isAvailableNow: true,
    verifiedBadge: true,
    cinVerified: true,
    cinNumberMasked: 'BK***45',
    completedJobs: 19,
    responseMinutes: 20,
    diplomaFr: 'OFPPT',
    diplomaAr: 'دبلوم',
    phone: '+212661234567',
    location: {
      lat: 33.57,
      lng: -7.58,
      city: 'Casablanca',
      quartier: 'Maârif',
      quartierAr: 'المعاريف',
    },
    reviews: [],
    ...overrides,
  };
}

function makeLead(overrides: Partial<LeadRecord> = {}): LeadRecord {
  return {
    id: 'lead-101',
    clientId: 'client-1',
    jobRef: 'MLK-101',
    title: 'Fuite chauffe-eau urgente',
    trade: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Chauffe-eau qui fuit depuis ce matin',
    photos: [],
    budgetMad: 450,
    urgency: 'urgent',
    preferredDate: '2026-06-15',
    preferredTimeSlot: '09:00 - 12:00',
    creditCost: 2,
    unlockedCount: 0,
    maxUnlocks: 3,
    unlockedBy: [],
    unreachableFlags: [],
    refundedUids: [],
    status: 'open',
    clientPhoneVerified: true,
    createdAtIso: '2026-06-15T11:20:00.000Z',
    updatedAtIso: '2026-06-15T11:20:00.000Z',
    ...overrides,
  };
}

test('RBAC role matrix strictly scopes module and action permissions', () => {
  assert.equal(normalizeAdminRole('super_admin'), 'super_admin');
  assert.equal(normalizeAdminRole('ops'), 'ops');
  assert.equal(normalizeAdminRole('finance'), 'finance');
  assert.equal(normalizeAdminRole('client'), null);

  // super_admin has full access
  assert.equal(canAccessAdminModule('super_admin', 'settings'), true);
  assert.equal(canAccessAdminModule('super_admin', 'finance'), true);
  assert.equal(canAccessAdminModule('super_admin', 'verifications'), true);
  assert.equal(canPerformAdminAction('super_admin', 'manage_settings'), true);

  // ops handles CIN, leads, users, support — never finance or platform settings
  assert.equal(canAccessAdminModule('ops', 'verifications'), true);
  assert.equal(canAccessAdminModule('ops', 'leads'), true);
  assert.equal(canAccessAdminModule('ops', 'support'), true);
  assert.equal(canAccessAdminModule('ops', 'finance'), false);
  assert.equal(canAccessAdminModule('ops', 'settings'), false);
  assert.equal(canPerformAdminAction('ops', 'manage_topups'), false);
  assert.equal(canPerformAdminAction('ops', 'manage_settings'), false);

  // finance handles topups, ledger, adjustments, users — never CIN, leads, support, or settings
  assert.equal(canAccessAdminModule('finance', 'finance'), true);
  assert.equal(canAccessAdminModule('finance', 'audit-logs'), true);
  assert.equal(canAccessAdminModule('finance', 'verifications'), false);
  assert.equal(canAccessAdminModule('finance', 'leads'), false);
  assert.equal(canAccessAdminModule('finance', 'support'), false);
  assert.equal(canAccessAdminModule('finance', 'settings'), false);
  assert.equal(canPerformAdminAction('finance', 'adjust_wallets'), true);
  assert.equal(canPerformAdminAction('finance', 'manage_verifications'), false);

  // Fail-closed: null / undefined role has ZERO module or action access
  assert.equal(canAccessAdminModule(null, 'overview'), false);
  assert.equal(canAccessAdminModule(null, 'settings'), false);
  assert.equal(canAccessAdminModule(undefined, 'finance'), false);
  assert.equal(canPerformAdminAction(null, 'manage_settings'), false);
  assert.equal(canPerformAdminAction(undefined, 'manage_users'), false);
  assert.deepEqual(getAllowedAdminModules(null), []);
  assert.deepEqual(getAllowedAdminModules(undefined), []);
});

test('computeAdminOverviewKpis aggregates MAD revenue, credit burn, refund %, unlock %, and range filters', () => {
  const topups: TopupRequest[] = [
    {
      id: 'top-1',
      uid: 'prov-1',
      artisanRefCode: 'MK-1001',
      packId: 'artisan',
      amountMAD: 250,
      creditsToGrant: 30,
      method: 'virement',
      receiptUrl: null,
      status: 'approved',
      createdAtIso: '2026-06-15T09:00:00.000Z',
      reviewedAtIso: '2026-06-15T09:10:00.000Z',
      reviewedBy: 'admin-1',
    },
    {
      id: 'top-old',
      uid: 'prov-2',
      artisanRefCode: 'MK-1002',
      packId: 'depart',
      amountMAD: 100,
      creditsToGrant: 10,
      method: 'cashplus',
      receiptUrl: null,
      status: 'approved',
      createdAtIso: '2026-05-01T09:00:00.000Z',
      reviewedAtIso: '2026-05-01T09:05:00.000Z',
      reviewedBy: 'admin-1',
    },
  ];

  const ledger: WalletLedgerEntry[] = [
    {
      id: 'l1',
      uid: 'prov-1',
      type: 'lead_unlock',
      amount: -2,
      referenceId: 'lead-1',
      idempotencyKey: 'k1',
      note: 'unlock',
      createdAtIso: '2026-06-15T10:00:00.000Z',
    },
    {
      id: 'l2',
      uid: 'prov-2',
      type: 'lead_unlock',
      amount: -2,
      referenceId: 'lead-2',
      idempotencyKey: 'k2',
      note: 'unlock',
      createdAtIso: '2026-06-15T10:15:00.000Z',
    },
    {
      id: 'l3',
      uid: 'prov-2',
      type: 'refund',
      amount: 2,
      referenceId: 'lead-2',
      idempotencyKey: 'k3',
      note: 'refund',
      createdAtIso: '2026-06-15T11:00:00.000Z',
    },
  ];

  const leads: LeadRecord[] = [
    makeLead({ id: 'lead-1', unlockedCount: 3, unlockedBy: ['p1', 'p2', 'p3'], status: 'closed_to_quotes' }),
    makeLead({ id: 'lead-2', unlockedCount: 1, unlockedBy: ['p1'], status: 'open' }),
    makeLead({ id: 'lead-3', unlockedCount: 0, unlockedBy: [], status: 'open' }),
    makeLead({ id: 'lead-4', unlockedCount: 0, unlockedBy: [], status: 'open', createdAtIso: '2026-05-01T08:00:00.000Z' }),
  ];

  const wallets: ProviderWallet[] = [
    {
      uid: 'prov-1',
      balance: 28,
      artisanRefCode: 'MK-1001',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 250,
      proPassExpiresAtIso: '2026-07-01T00:00:00.000Z',
      updatedAtIso: '2026-06-15T10:00:00.000Z',
    },
  ];

  const providers: VettedProvider[] = [
    makeProvider({ uid: 'prov-1', verifiedBadge: true, isAvailableNow: true }),
    makeProvider({ uid: 'prov-2', verifiedBadge: true, isAvailableNow: false }),
    makeProvider({ uid: 'prov-3', verifiedBadge: false, isAvailableNow: true }),
  ];

  const todayKpis = computeAdminOverviewKpis({
    topups,
    ledger,
    leads,
    providers,
    wallets,
    range: 'today',
    nowMs: NOW_MS,
  });

  // 250 MAD approved today + 199 MAD active Pro Pass
  assert.equal(todayKpis.revenueCollectedMad, 449);
  assert.equal(todayKpis.approvedTopupsCount, 1);
  assert.equal(todayKpis.proPassActiveCount, 1);
  assert.equal(todayKpis.creditsConsumed, 4);
  assert.equal(todayKpis.creditsRefunded, 2);
  assert.equal(todayKpis.netCreditBurn, 2);
  assert.equal(todayKpis.refundRatePct, 50);
  assert.equal(todayKpis.leadsPublished, 3);
  assert.equal(todayKpis.leadsUnlockedAtLeastOnce, 2);
  assert.equal(todayKpis.unlockRatePct, 66.7);
  assert.equal(todayKpis.leadsReachedFullCap, 1);
  assert.equal(todayKpis.verifiedProvidersCount, 2);
  assert.equal(todayKpis.availableNowProvidersCount, 1);

  const allTimeKpis = computeAdminOverviewKpis({
    topups,
    ledger,
    leads,
    providers,
    wallets,
    range: 'all',
    nowMs: NOW_MS,
  });
  assert.equal(allTimeKpis.revenueCollectedMad, 549);
  assert.equal(allTimeKpis.leadsPublished, 4);
});

test('computeAdminSlaAlerts detects >15m topups, >24h CIN, >20m 0-unlock SOS leads, and unreachable flags', () => {
  const topups: TopupRequest[] = [
    {
      id: 't-late',
      uid: 'p1',
      artisanRefCode: 'MK-1',
      packId: 'depart',
      amountMAD: 100,
      creditsToGrant: 10,
      method: 'cashplus',
      receiptUrl: null,
      status: 'pending',
      createdAtIso: '2026-06-15T11:40:00.000Z', // 20m ago -> breach
      reviewedAtIso: null,
      reviewedBy: null,
    },
    {
      id: 't-fresh',
      uid: 'p2',
      artisanRefCode: 'MK-2',
      packId: 'depart',
      amountMAD: 100,
      creditsToGrant: 10,
      method: 'virement',
      receiptUrl: null,
      status: 'pending',
      createdAtIso: '2026-06-15T11:55:00.000Z', // 5m ago -> ok
      reviewedAtIso: null,
      reviewedBy: null,
    },
  ];

  const kycDocs: ProviderKycDocumentRecord[] = [
    {
      uid: 'p1',
      cinNumberMasked: 'AB***12',
      cinFrontUrl: 'https://example.com/f.jpg',
      cinBackUrl: 'https://example.com/b.jpg',
      status: 'submitted',
      submittedAtIso: '2026-06-14T10:00:00.000Z', // 26h ago -> breach
    },
    {
      uid: 'p2',
      cinNumberMasked: 'CD***34',
      cinFrontUrl: 'https://example.com/f2.jpg',
      cinBackUrl: 'https://example.com/b2.jpg',
      status: 'submitted',
      submittedAtIso: '2026-06-15T06:00:00.000Z', // 6h ago -> ok
    },
  ];

  const leads: LeadRecord[] = [
    makeLead({
      id: 'sos-breach',
      urgency: 'urgent',
      unlockedCount: 0,
      createdAtIso: '2026-06-15T11:30:00.000Z', // 30m ago -> breach
    }),
    makeLead({
      id: 'flag-lead',
      urgency: 'this_week',
      unlockedCount: 1,
      unlockedBy: ['p1'],
      unreachableFlags: ['p1'],
      refundedUids: [],
    }),
  ];

  const sla = computeAdminSlaAlerts({ topups, kycDocs, leads, nowMs: NOW_MS });
  assert.equal(sla.pendingTopupsTotal, 2);
  assert.equal(sla.pendingTopupsOver15m, 1);
  assert.equal(sla.pendingCinTotal, 2);
  assert.equal(sla.pendingCinOver24h, 1);
  assert.equal(sla.urgentZeroUnlockOver20m, 1);
  assert.equal(sla.unreachableFlaggedLeads, 1);
});

test('14-day trend and City x Trade supply/demand matrix compute accurately', () => {
  const leads: LeadRecord[] = [
    makeLead({ id: 'l1', city: 'Casablanca', trade: 'Plomberie', createdAtIso: '2026-06-15T08:00:00.000Z' }),
    makeLead({ id: 'l2', city: 'Casablanca', trade: 'Plomberie', createdAtIso: '2026-06-15T09:00:00.000Z' }),
    makeLead({ id: 'l3', city: 'Rabat', trade: 'Électricité', createdAtIso: '2026-06-14T14:00:00.000Z' }),
  ];
  const ledger: WalletLedgerEntry[] = [
    {
      id: 'e1',
      uid: 'p1',
      type: 'lead_unlock',
      amount: -2,
      referenceId: 'l1',
      idempotencyKey: 'k1',
      note: 'u',
      createdAtIso: '2026-06-15T08:30:00.000Z',
    },
  ];

  const trend = build14DayLeadsVsUnlocksTrend({ leads, ledger, nowMs: NOW_MS });
  assert.equal(trend.length, 14);
  assert.equal(trend[13].dateIso, '2026-06-15');
  assert.equal(trend[13].leadsPosted, 2);
  assert.equal(trend[13].leadUnlocks, 1);
  assert.equal(trend[12].leadsPosted, 1);

  const matrix = buildCityTradeSupplyDemand({
    leads,
    providers: [
      makeProvider({ uid: 'p1', verifiedBadge: true, isAvailableNow: true, category: 'Plomberie' }),
    ],
  });
  // Rabat / Électricité has 1 lead & 0 verified pros -> Sous-doté
  const rabatRow = matrix.find((r) => r.city === 'Rabat' && r.trade === 'Électricité');
  assert.ok(rabatRow);
  assert.equal(rabatRow.ratioLabel, 'Sous-doté');
});

test('formatWalletLedgerCsv escapes commas and quotes properly for accounting export', () => {
  const csv = formatWalletLedgerCsv([
    {
      id: 'led-1',
      uid: 'p1',
      artisanRefCode: 'MK-4242',
      providerName: 'Maâlem "Hassan", Plombier',
      type: 'admin_adjustment',
      amount: 5,
      referenceId: 'adm-1',
      idempotencyKey: 'adj-1',
      note: 'Bonus geste commercial, incident #42',
      createdAtIso: '2026-06-15T10:00:00.000Z',
    },
  ]);

  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^ID,Date,Code Maâlem/);
  assert.match(lines[1], /"Maâlem ""Hassan"", Plombier"/);
  assert.match(lines[1], /"Bonus geste commercial, incident #42"/);
});

test('runAdminGlobalQuickSearch matches MK-XXXX, phone, Lead ID and respects RBAC', () => {
  const prov = makeProvider({ uid: 'p-1', phone: '+212661998877' });
  const walletsByUid = new Map<string, ProviderWallet>([
    [
      'p-1',
      {
        uid: 'p-1',
        balance: 10,
        artisanRefCode: 'MK-7788',
        welcomeBonusClaimed: true,
        totalPurchasedMAD: 100,
        proPassExpiresAtIso: null,
        updatedAtIso: '2026-06-15T10:00:00.000Z',
      },
    ],
  ]);
  const users: UserProfileRecord[] = [
    {
      uid: 'c-1',
      role: 'client',
      fullName: 'Nadia Bennani',
      phone: '+212662112233',
      city: 'Casablanca',
      neighborhood: 'Anfa',
      languagePref: 'fr',
      verifiedBadge: false,
    },
  ];
  const leads = [makeLead({ id: 'lead-999', jobRef: 'MLK-999' })];
  const topups: TopupRequest[] = [
    {
      id: 'top-99',
      uid: 'p-1',
      artisanRefCode: 'MK-7788',
      providerName: prov.fullNameFr,
      packId: 'depart',
      amountMAD: 100,
      creditsToGrant: 10,
      method: 'virement',
      receiptUrl: null,
      status: 'pending',
      createdAtIso: '2026-06-15T10:00:00.000Z',
      reviewedAtIso: null,
      reviewedBy: null,
    },
  ];

  // MK-7788 returns provider + topup for super_admin, but NO topup for ops
  const superHits = runAdminGlobalQuickSearch({
    query: 'MK-7788',
    providers: [prov],
    users,
    walletsByUid,
    leads,
    topups,
    role: 'super_admin',
  });
  assert.equal(superHits.some((h) => h.kind === 'provider'), true);
  assert.equal(superHits.some((h) => h.kind === 'topup'), true);

  const opsHits = runAdminGlobalQuickSearch({
    query: 'MK-7788',
    providers: [prov],
    users,
    walletsByUid,
    leads,
    topups,
    role: 'ops',
  });
  assert.equal(opsHits.some((h) => h.kind === 'provider'), true);
  assert.equal(opsHits.some((h) => h.kind === 'topup'), false);

  // Lead ID search returns lead for ops, hidden for finance
  const financeLeadHits = runAdminGlobalQuickSearch({
    query: 'MLK-999',
    providers: [prov],
    users,
    walletsByUid,
    leads,
    topups,
    role: 'finance',
  });
  assert.equal(financeLeadHits.length, 0);
});

test('WhatsApp deep link builders generate valid wa.me URLs with Moroccan phone normalization', () => {
  const cinUrl = buildAdminCinWhatsAppUrl({
    phone: '0661-23-45-67',
    providerName: 'Karim',
    artisanRefCode: 'MK-1234',
    decision: 'approved',
  });
  assert.match(cinUrl, /^https:\/\/wa\.me\/212661234567\?text=/);
  assert.match(decodeURIComponent(cinUrl), /MK-1234/);
  assert.match(decodeURIComponent(cinUrl), /\+3 Crédits/);

  const sosUrl = buildAdminSosNudgeWhatsAppUrl({
    phone: '+212 6 61 00 11 22',
    providerName: 'Hassan',
    lead: {
      jobRef: 'MLK-500',
      trade: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      title: 'Fuite urgente',
      creditCost: 2,
    },
  });
  assert.match(sosUrl, /^https:\/\/wa\.me\/212661001122\?text=/);
  assert.match(decodeURIComponent(sosUrl), /MLK-500/);
});

test('resolvePostAuthTargetPath redirects authorized admins to /admin even with default client profile', async () => {
  const { resolvePostAuthTargetPath } = await import('./authHelpers.ts');

  assert.equal(
    resolvePostAuthTargetPath({ hasAdminAccess: true, role: 'client', signupIntent: 'client' }),
    '/admin'
  );
  assert.equal(
    resolvePostAuthTargetPath({ hasAdminAccess: true, role: null, signupIntent: null }),
    '/admin'
  );
  assert.equal(
    resolvePostAuthTargetPath({
      hasAdminAccess: true,
      role: 'client',
      redirectTo: '/admin/verifications',
    }),
    '/admin/verifications'
  );
  assert.equal(
    resolvePostAuthTargetPath({ hasAdminAccess: false, role: 'client', signupIntent: 'client' }),
    '/dashboard'
  );
  assert.equal(
    resolvePostAuthTargetPath({
      hasAdminAccess: false,
      role: 'provider',
      hasOwnProvider: true,
    }),
    '/provider/dashboard'
  );
});

test('runAdminGlobalQuickSearch fails closed when role is null', () => {
  const hits = runAdminGlobalQuickSearch({
    query: 'MK-7788',
    providers: [makeProvider({ uid: 'p-1', phone: '+212661998877' })],
    users: [],
    walletsByUid: new Map(),
    leads: [makeLead({ id: 'lead-1', jobRef: 'MLK-101' })],
    topups: [],
    role: null,
  });
  assert.deepEqual(hits, []);
});

test('ADMIN_COPY has 100% FR/AR namespace & key parity with non-empty strings', () => {
  const frNamespaces = Object.keys(ADMIN_COPY.fr).sort();
  const arNamespaces = Object.keys(ADMIN_COPY.ar).sort();
  assert.deepEqual(frNamespaces, arNamespaces);
  assert.equal(frNamespaces.length, 9);

  for (const ns of frNamespaces as Array<keyof typeof ADMIN_COPY.fr>) {
    const frKeys = Object.keys(ADMIN_COPY.fr[ns]).sort();
    const arKeys = Object.keys(ADMIN_COPY.ar[ns]).sort();
    assert.deepEqual(frKeys, arKeys, `Namespace ${String(ns)} key mismatch`);
    for (const k of frKeys) {
      const frVal = (ADMIN_COPY.fr[ns] as Record<string, string>)[k];
      const arVal = (ADMIN_COPY.ar[ns] as Record<string, string>)[k];
      assert.equal(typeof frVal, 'string');
      assert.equal(typeof arVal, 'string');
      assert.ok(frVal.trim().length > 0, `Empty FR value for ${String(ns)}.${k}`);
      assert.ok(arVal.trim().length > 0, `Empty AR value for ${String(ns)}.${k}`);
    }
  }
});
