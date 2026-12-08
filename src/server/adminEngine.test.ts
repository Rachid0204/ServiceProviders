import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustProviderWalletTransaction,
  approveCinVerificationTransaction,
  approveTopupWithAudit,
  fetchServerOverviewMetrics,
  refundLeadWithAudit,
  rejectCinVerificationTransaction,
  rejectTopupWithAudit,
  updateSystemConfigSectionTransaction,
  updateUserAdminStatusTransaction,
  type AdminActorContext,
} from './adminEngine.ts';
import {
  buildStructuredAggregationQuery,
  buildStructuredQuery,
  resolveFirestoreRestConfig,
  FirestoreRestClient,
} from './firestoreRestClient.ts';
import {
  FirestoreRestWalletStore,
  WalletEngineError,
  type WalletStoreAdapter,
  type WalletTxContext,
  type WalletTxSnapshot,
} from './walletEngine.ts';

class InMemoryWalletStore implements WalletStoreAdapter {
  readonly docs = new Map<string, Record<string, unknown>>();
  txCount = 0;

  seed(path: string, data: Record<string, unknown>): void {
    this.docs.set(path, structuredClone(data));
  }

  async getDocument(docPath: string): Promise<WalletTxSnapshot> {
    const found = this.docs.get(docPath);
    return found ? { exists: true, data: structuredClone(found) } : { exists: false, data: null };
  }

  async runTransaction<T>(fn: (tx: WalletTxContext) => Promise<T>): Promise<T> {
    this.txCount += 1;
    const pending: Array<{
      kind: 'create' | 'update' | 'set';
      docPath: string;
      data: Record<string, unknown>;
      serverTimestampFields: string[];
    }> = [];

    const tx: WalletTxContext = {
      get: (docPath) => this.getDocument(docPath),
      create: (docPath, data, serverTimestampFields = []) => {
        pending.push({ kind: 'create', docPath, data, serverTimestampFields });
      },
      update: (docPath, data, serverTimestampFields = []) => {
        pending.push({ kind: 'update', docPath, data, serverTimestampFields });
      },
      set: (docPath, data, serverTimestampFields = []) => {
        pending.push({ kind: 'set', docPath, data, serverTimestampFields });
      },
    };

    const result = await fn(tx);
    const nowIso = new Date().toISOString();

    for (const op of pending) {
      if (op.kind === 'create' && this.docs.has(op.docPath)) {
        throw new Error(`Document already exists: ${op.docPath}`);
      }
      if (op.kind === 'update' && !this.docs.has(op.docPath)) {
        throw new Error(`Document does not exist: ${op.docPath}`);
      }
      const next = structuredClone(op.data);
      for (const f of op.serverTimestampFields) {
        next[f] = nowIso;
      }
      this.docs.set(op.docPath, next);
    }

    return result;
  }

  findByPrefix(prefix: string): Array<{ path: string; data: Record<string, unknown> }> {
    const hits: Array<{ path: string; data: Record<string, unknown> }> = [];
    for (const [k, v] of this.docs.entries()) {
      if (k.startsWith(prefix)) hits.push({ path: k, data: v });
    }
    return hits;
  }
}

const SUPER_ADMIN: AdminActorContext = {
  uid: 'admin-super-1',
  email: 'superadmin@moul-lkhedma.ma',
  role: 'super_admin',
};

const FINANCE_ADMIN: AdminActorContext = {
  uid: 'admin-fin-1',
  email: 'finance@moul-lkhedma.ma',
  role: 'finance',
};

test('approveCinVerificationTransaction verifies CIN, grants +3 welcome bonus ONCE, and writes audit log', async () => {
  const store = new InMemoryWalletStore();
  store.seed('providerDocuments/prov-1', {
    uid: 'prov-1',
    cinNumberMasked: 'BK***45',
    cinFrontUrl: 'https://example.com/front.jpg',
    cinBackUrl: 'https://example.com/back.jpg',
    status: 'submitted',
    submittedAt: '2026-06-14T10:00:00.000Z',
  });
  store.seed('providers/prov-1', {
    uid: 'prov-1',
    fullNameFr: 'Maâlem Karim',
    verifiedBadge: false,
    cinStatus: 'pending',
    ofpptVerified: false,
    createdAt: '2026-06-14T09:00:00.000Z',
  });
  store.seed('users/prov-1', {
    uid: 'prov-1',
    fullName: 'Maâlem Karim',
    verifiedBadge: false,
    createdAt: '2026-06-14T09:00:00.000Z',
  });

  const first = await approveCinVerificationTransaction(store, {
    providerUid: 'prov-1',
    actor: SUPER_ADMIN,
    ofpptVerified: true,
    reason: 'CIN lisible + diplôme ISTA vérifié',
  });

  assert.equal(first.cinStatus, 'verified');
  assert.equal(first.ofpptVerified, true);
  assert.equal(first.welcomeBonusGranted, true);
  assert.equal(first.creditsGranted, 3);
  assert.equal(first.newBalance, 3);

  const wallet = (await store.getDocument('provider_wallets/prov-1')).data;
  assert.equal(wallet?.balance, 3);
  assert.equal(wallet?.welcomeBonusClaimed, true);

  const ledger = (await store.getDocument('wallet_ledger/welcome_bonus_prov-1')).data;
  assert.equal(ledger?.type, 'welcome_bonus');
  assert.equal(ledger?.amount, 3);

  const audits = store.findByPrefix('admin_audit_logs/');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].data.actionType, 'cin_approved');
  assert.equal(audits[0].data.adminUid, SUPER_ADMIN.uid);
  assert.equal((audits[0].data.beforeState as Record<string, unknown>).verifiedBadge, false);
  assert.equal((audits[0].data.afterState as Record<string, unknown>).verifiedBadge, true);

  // Calling approve a second time must be idempotent for the welcome bonus (0 extra credits)
  const second = await approveCinVerificationTransaction(store, {
    providerUid: 'prov-1',
    actor: SUPER_ADMIN,
  });
  assert.equal(second.welcomeBonusGranted, false);
  assert.equal(second.creditsGranted, 0);
  assert.equal(second.newBalance, 3);
});

test('rejectCinVerificationTransaction stores structured reason + note and logs audit entry', async () => {
  const store = new InMemoryWalletStore();
  store.seed('providerDocuments/prov-2', {
    uid: 'prov-2',
    status: 'submitted',
    submittedAt: '2026-06-14T10:00:00.000Z',
  });
  store.seed('providers/prov-2', {
    uid: 'prov-2',
    verifiedBadge: false,
    cinStatus: 'pending',
    createdAt: '2026-06-14T09:00:00.000Z',
  });

  const res = await rejectCinVerificationTransaction(store, {
    providerUid: 'prov-2',
    actor: SUPER_ADMIN,
    rejectionReason: 'Photo floue',
    rejectionNote: 'Merci de reprendre le verso sans flash',
  });

  assert.equal(res.cinStatus, 'rejected');
  const prov = (await store.getDocument('providers/prov-2')).data;
  assert.equal(prov?.cinStatus, 'rejected');
  assert.equal(prov?.cinRejectionReason, undefined, 'cinRejectionReason must not be exposed on public /providers/{uid}');
  assert.equal(prov?.cinRejectionNote, undefined, 'cinRejectionNote must not be exposed on public /providers/{uid}');

  const privateProv = (await store.getDocument('providers/prov-2/private/profile')).data;
  assert.equal(privateProv?.cinRejectionReason, 'Photo floue');
  assert.equal(privateProv?.cinRejectionNote, 'Merci de reprendre le verso sans flash');

  const audits = store.findByPrefix('admin_audit_logs/');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].data.actionType, 'cin_rejected');
});

test('adjustProviderWalletTransaction supports signed deltas, prevents negative balances, enforces idempotency and reason', async () => {
  const store = new InMemoryWalletStore();
  store.seed('provider_wallets/prov-3', {
    balance: 10,
    artisanRefCode: 'MK-3333',
    welcomeBonusClaimed: true,
    totalPurchasedMAD: 100,
    proPassExpiresAt: null,
  });

  // Missing reason rejected
  await assert.rejects(
    () =>
      adjustProviderWalletTransaction(store, {
        providerUid: 'prov-3',
        delta: 5,
        reason: 'ok',
        actor: FINANCE_ADMIN,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'REASON_REQUIRED'
  );

  // Negative balance prevented
  await assert.rejects(
    () =>
      adjustProviderWalletTransaction(store, {
        providerUid: 'prov-3',
        delta: -15,
        reason: 'Correction débit excessive',
        actor: FINANCE_ADMIN,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'NEGATIVE_BALANCE'
  );

  // Valid adjustment with idempotency key
  const adj = await adjustProviderWalletTransaction(store, {
    providerUid: 'prov-3',
    delta: 5,
    reason: 'Geste commercial incident technique',
    actor: FINANCE_ADMIN,
    idempotencyKey: 'adj_unique_1',
  });
  assert.equal(adj.previousBalance, 10);
  assert.equal(adj.newBalance, 15);
  assert.equal(adj.artisanRefCode, 'MK-3333');

  const ledger = (await store.getDocument('wallet_ledger/adj_unique_1')).data;
  assert.equal(ledger?.type, 'admin_adjustment');
  assert.equal(ledger?.amount, 5);

  const audits = store.findByPrefix('admin_audit_logs/');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].data.actionType, 'wallet_adjusted');

  // Replay with same idempotencyKey blocked
  await assert.rejects(
    () =>
      adjustProviderWalletTransaction(store, {
        providerUid: 'prov-3',
        delta: 5,
        reason: 'Geste commercial incident technique',
        actor: FINANCE_ADMIN,
        idempotencyKey: 'adj_unique_1',
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'ADJUSTMENT_ALREADY_APPLIED'
  );
});

test('updateUserAdminStatusTransaction handles suspension, OFPPT toggle, and Pro Pass activation with bonus credits', async () => {
  const store = new InMemoryWalletStore();
  store.seed('users/prov-4', {
    uid: 'prov-4',
    accountStatus: 'active',
    createdAt: '2026-06-01T00:00:00.000Z',
  });
  store.seed('providers/prov-4', {
    uid: 'prov-4',
    ofpptVerified: false,
    createdAt: '2026-06-01T00:00:00.000Z',
  });
  store.seed('provider_wallets/prov-4', {
    balance: 4,
    artisanRefCode: 'MK-4444',
    welcomeBonusClaimed: true,
    totalPurchasedMAD: 100,
    proPassExpiresAt: null,
  });

  const fixedNow = Date.parse('2026-06-15T12:00:00.000Z');
  const res = await updateUserAdminStatusTransaction(store, {
    targetUid: 'prov-4',
    actor: SUPER_ADMIN,
    nowMs: fixedNow,
    patch: {
      accountStatus: 'suspended',
      suspensionReason: 'Non-respect charte client',
      ofpptVerified: true,
      proPassEnabled: true,
      proPassDays: 30,
      proPassBonusCredits: 10,
      reason: 'Audit complet profil Maâlem',
    },
  });

  assert.equal(res.accountStatus, 'suspended');
  assert.equal(res.ofpptVerified, true);
  assert.equal(res.newBalance, 14);
  assert.ok(res.proPassExpiresAtIso);

  const userDoc = (await store.getDocument('users/prov-4')).data;
  assert.equal(userDoc?.accountStatus, 'suspended');
  assert.equal(userDoc?.suspensionReason, 'Non-respect charte client');

  const provDoc = (await store.getDocument('providers/prov-4')).data;
  assert.equal(provDoc?.ofpptVerified, true);

  const walletDoc = (await store.getDocument('provider_wallets/prov-4')).data;
  assert.equal(walletDoc?.balance, 14);

  const audits = store.findByPrefix('admin_audit_logs/');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].data.targetId, 'prov-4');
});

test('updateSystemConfigSectionTransaction persists system_config section and writes audit log', async () => {
  const store = new InMemoryWalletStore();
  const res = await updateSystemConfigSectionTransaction(store, {
    section: 'topup_instructions',
    payload: {
      bankName: 'Attijariwafa Bank',
      rib: '007 780 0001234567890123 45',
      supportWhatsAppPhone: '+212661000000',
    },
    actor: SUPER_ADMIN,
    reason: 'Mise à jour RIB entreprise',
  });

  assert.equal(res.section, 'topup_instructions');
  const doc = (await store.getDocument('system_config/topup_instructions')).data;
  assert.equal(doc?.bankName, 'Attijariwafa Bank');
  assert.equal(doc?.updatedByUid, SUPER_ADMIN.uid);

  const audits = store.findByPrefix('admin_audit_logs/');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].data.actionType, 'config_updated');
  assert.equal(audits[0].data.targetCollection, 'system_config');
});

test('approveTopupWithAudit, rejectTopupWithAudit, and refundLeadWithAudit write immutable audit entries', async () => {
  const store = new InMemoryWalletStore();
  store.seed('topup_requests/req-1', {
    uid: 'prov-5',
    artisanRefCode: 'MK-5555',
    packId: 'depart',
    amountMAD: 100,
    creditsToGrant: 10,
    method: 'virement',
    status: 'pending',
    createdAt: '2026-06-15T10:00:00.000Z',
  });
  store.seed('topup_requests/req-2', {
    uid: 'prov-5',
    artisanRefCode: 'MK-5555',
    packId: 'artisan',
    amountMAD: 250,
    creditsToGrant: 30,
    method: 'cashplus',
    status: 'pending',
    createdAt: '2026-06-15T10:05:00.000Z',
  });
  store.seed('provider_wallets/prov-5', {
    balance: 2,
    artisanRefCode: 'MK-5555',
    welcomeBonusClaimed: true,
    totalPurchasedMAD: 0,
    proPassExpiresAt: null,
  });
  store.seed('leads/lead-5', {
    clientId: 'cli-5',
    jobRef: 'MLK-5',
    title: 'Panne électrique',
    trade: 'Électricité',
    city: 'Casablanca',
    neighborhood: 'Anfa',
    creditCost: 2,
    unlockedCount: 1,
    maxUnlocks: 3,
    unlockedBy: ['prov-5'],
    unreachableFlags: ['prov-5'],
    refundedUids: [],
    status: 'open',
    clientPhoneVerified: true,
    createdAt: '2026-06-15T08:00:00.000Z',
  });

  const txBeforeApprove = store.txCount;
  const approved = await approveTopupWithAudit(store, {
    reqId: 'req-1',
    actor: FINANCE_ADMIN,
  });
  assert.equal(approved.newBalance, 12);
  assert.equal(
    store.txCount - txBeforeApprove,
    1,
    'approveTopupWithAudit must commit financial mutation + audit log in a single atomic transaction'
  );

  const txBeforeReject = store.txCount;
  const rejected = await rejectTopupWithAudit(store, {
    reqId: 'req-2',
    actor: FINANCE_ADMIN,
    reason: 'Reçu illisible',
  });
  assert.equal(rejected.status, 'rejected');
  assert.equal(
    store.txCount - txBeforeReject,
    1,
    'rejectTopupWithAudit must commit topup rejection + audit log in a single atomic transaction'
  );

  const txBeforeRefund = store.txCount;
  const refunded = await refundLeadWithAudit(store, {
    leadId: 'lead-5',
    actor: SUPER_ADMIN,
    reason: 'Client injoignable confirmé',
  });
  assert.equal(refunded.totalCreditsRefunded, 2);
  assert.equal(refunded.leadStatus, 'refunded');
  assert.equal(
    store.txCount - txBeforeRefund,
    1,
    'refundLeadWithAudit must commit lead refund + audit log in a single atomic transaction'
  );

  const walletAfter = (await store.getDocument('provider_wallets/prov-5')).data;
  assert.equal(walletAfter?.balance, 14);

  const audits = store.findByPrefix('admin_audit_logs/');
  const types = audits.map((a) => a.data.actionType).sort();
  assert.deepEqual(types, ['lead_refunded', 'topup_approved', 'topup_rejected']);
});

test('fetchServerOverviewMetrics uses runAggregationQuery and runQuery with zero listDocuments calls', async () => {
  const structured = buildStructuredQuery(
    'providers',
    [
      { field: 'category', value: 'Plomberie' },
      { field: 'location.city', value: 'Casablanca' },
      { field: 'cinStatus', value: 'verified' },
    ],
    { limit: 30 }
  );
  assert.equal(structured.limit, 30);

  const agg = buildStructuredAggregationQuery(
    'topup_requests',
    [
      { alias: 'approvedCount', type: 'count' },
      { alias: 'approvedSumMad', type: 'sum', field: 'amountMAD' },
    ],
    [{ field: 'status', value: 'approved' }]
  );
  assert.equal((agg.aggregations as unknown[]).length, 2);

  let listDocumentsCalls = 0;
  let aggCalls = 0;
  let queryCalls = 0;

  const fakeClient = {
    listDocuments: async () => {
      listDocumentsCalls += 1;
      return [];
    },
    runAggregationQuery: async (_collection: string, aggregations: Array<{ alias: string }>) => {
      aggCalls += 1;
      const result: Record<string, number> = {};
      for (const item of aggregations) {
        if (item.alias === 'verifiedCount') result[item.alias] = 25;
        else if (item.alias === 'availableCount') result[item.alias] = 9;
        else if (item.alias === 'proPassActiveCount') result[item.alias] = 2;
        else if (item.alias === 'approvedCount') result[item.alias] = 5;
        else if (item.alias === 'approvedSumMad') result[item.alias] = 1250;
        else if (item.alias === 'pendingCount') result[item.alias] = 3;
        else if (item.alias === 'pendingCinCount') result[item.alias] = 4;
        else if (item.alias === 'totalLeads') result[item.alias] = 40;
      }
      return result;
    },
    getDocument: async (docPath: string) => ({
      exists: docPath === 'system_config/pricing',
      path: docPath,
      data: docPath === 'system_config/pricing' ? { proPassMonthlyPriceMad: 249 } : null,
    }),
    runQuery: async () => {
      queryCalls += 1;
      return [];
    },
  } as unknown as FirestoreRestClient;

  const metrics = await fetchServerOverviewMetrics(fakeClient, 'all');
  assert.equal(listDocumentsCalls, 0);
  assert.equal(aggCalls, 7);
  assert.ok(queryCalls >= 4);
  assert.equal(metrics.kpis.verifiedProvidersCount, 25);
  assert.equal(metrics.kpis.availableNowProvidersCount, 9);
  assert.equal(metrics.kpis.proPassActiveCount, 2);
  assert.equal(metrics.kpis.revenueCollectedMad, 1748);
  assert.equal(metrics.kpis.approvedTopupsCount, 5);
  assert.equal(metrics.kpis.leadsPublished, 40);
  assert.equal(metrics.sla.pendingTopupsTotal, 3);
  assert.equal(metrics.sla.pendingCinTotal, 4);
});

test('resolveFirestoreRestConfig resolves server and Vite Firebase env vars and ignores placeholders/DEFAULT', () => {
  const fromServerEnv = resolveFirestoreRestConfig({
    FIREBASE_PROJECT_ID: 'custom-prod-proj',
    FIREBASE_FIRESTORE_DATABASE_ID: 'custom-named-db',
    VITE_FIREBASE_PROJECT_ID: 'ignored-vite-proj',
    VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'ignored-vite-db',
  });
  assert.equal(fromServerEnv.projectId, 'custom-prod-proj');
  assert.equal(fromServerEnv.databaseId, 'custom-named-db');

  const fromViteEnv = resolveFirestoreRestConfig({
    VITE_FIREBASE_PROJECT_ID: 'vite-proj-1',
    VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'vite-db-1',
  });
  assert.equal(fromViteEnv.projectId, 'vite-proj-1');
  assert.equal(fromViteEnv.databaseId, 'vite-db-1');

  const ignoresPlaceholdersAndBadDefault = resolveFirestoreRestConfig({
    FIREBASE_PROJECT_ID: 'YOUR_PROJECT_ID',
    FIREBASE_FIRESTORE_DATABASE_ID: 'DEFAULT',
    VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'YOUR_DB_ID',
  });
  assert.equal(ignoresPlaceholdersAndBadDefault.projectId, 'serviceproviders-530c4');
  assert.equal(
    ignoresPlaceholdersAndBadDefault.databaseId,
    'ai-studio-721fde67-a110-4e25-bcc2-2f011a526460'
  );
});

test('approveCinVerificationTransaction strips legacy/disallowed/null fields so Firestore rules accept the update', async () => {
  const store = new InMemoryWalletStore();
  store.seed('providerDocuments/prov-legacy', {
    uid: 'prov-legacy',
    cinNumberMasked: 'AB••••12',
    cinFrontUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/front.jpg',
    cinBackUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/back.jpg',
    certificateUrl: '',
    businessLicenseUrl: null,
    legacyExtraField: 'should-be-dropped',
    status: 'submitted',
    submittedAt: '2026-06-01T10:00:00.000Z',
  });
  store.seed('providers/prov-legacy', {
    uid: 'prov-legacy',
    fullNameFr: 'Maâlem Rachid',
    fullNameAr: 'المعلم رشيد',
    category: 'Plomberie',
    bioFr: 'Plombier expérimenté à Casablanca depuis plus de dix ans.',
    bioAr: 'سباك ذو خبرة في الدار البيضاء منذ أكثر من عشر سنوات.',
    hourlyRateMAD: 150.4,
    fixedVisitFeeMAD: 100,
    experienceYears: 10,
    skills: ['Plomberie'],
    portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
    ratingAvg: 5,
    reviewCount: 0,
    isAvailableNow: true,
    verifiedBadge: false,
    cinStatus: 'pending',
    phone: '+212661234567',
    withdrawableBalanceMad: 500,
    diplomaFr: null,
    location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maarif', extra: 'x' },
    createdAt: '2026-06-01T09:00:00.000Z',
  });
  store.seed('users/prov-legacy', {
    uid: 'prov-legacy',
    role: 'provider',
    fullName: 'Maâlem Rachid',
    phone: '+212661234567',
    city: 'Casablanca',
    neighborhood: 'Maarif',
    languagePref: 'fr',
    verifiedBadge: false,
    email: 'legacy@example.com',
    bio: null,
    createdAt: '2026-06-01T08:00:00.000Z',
  });

  const res = await approveCinVerificationTransaction(store, {
    providerUid: 'prov-legacy',
    actor: SUPER_ADMIN,
    ofpptVerified: true,
  });
  assert.equal(res.cinStatus, 'verified');
  assert.equal(res.welcomeBonusGranted, true);

  const kyc = (await store.getDocument('providerDocuments/prov-legacy')).data;
  assert.equal('legacyExtraField' in (kyc || {}), false);
  assert.equal('certificateUrl' in (kyc || {}), false);
  assert.equal('businessLicenseUrl' in (kyc || {}), false);

  const prov = (await store.getDocument('providers/prov-legacy')).data;
  assert.equal('phone' in (prov || {}), false);
  assert.equal('withdrawableBalanceMad' in (prov || {}), false);
  assert.equal('diplomaFr' in (prov || {}), false);
  assert.equal(prov?.hourlyRateMAD, 150);
  assert.deepEqual(Object.keys((prov?.location as Record<string, unknown>) || {}).sort(), [
    'city',
    'lat',
    'lng',
    'quartier',
  ]);

  const user = (await store.getDocument('users/prov-legacy')).data;
  assert.equal('email' in (user || {}), false);
  assert.equal('bio' in (user || {}), false);
  assert.equal(user?.verifiedBadge, true);
});

test('FirestoreRestClient.getDocument uses POST :batchGet when called with a transaction token', async () => {
  const originalFetch = globalThis.fetch;
  const captured: Array<{ url: string; method?: string; body?: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    captured.push({
      url,
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    return new Response(
      JSON.stringify([
        {
          found: {
            name: 'projects/test-proj/databases/test-db/documents/providers/p1',
            fields: {
              uid: { stringValue: 'p1' },
              verifiedBadge: { booleanValue: false },
            },
          },
        },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const client = new FirestoreRestClient('tok', {
      projectId: 'test-proj',
      databaseId: 'test-db',
      baseOrigin: 'https://firestore.googleapis.com',
    });
    const snap = await client.getDocument('providers/p1', 'tx-token-123');
    assert.equal(snap.exists, true);
    assert.equal(snap.data?.uid, 'p1');
    assert.equal(captured.length, 1);
    assert.equal(captured[0].method, 'POST');
    assert.ok(captured[0].url.endsWith('/documents:batchGet'));
    const parsedBody = JSON.parse(captured[0].body || '{}') as {
      documents?: string[];
      transaction?: string;
    };
    assert.equal(parsedBody.transaction, 'tx-token-123');
    assert.deepEqual(parsedBody.documents, [
      'projects/test-proj/databases/test-db/documents/providers/p1',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('FirestoreRestWalletStore.runTransaction avoids IAM-only :beginTransaction, uses updateTime preconditions, and retries on conflict', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; body?: string }> = [];
  let commitAttempts = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    calls.push({
      url,
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : undefined,
    });

    if (url.includes(':beginTransaction')) {
      return new Response(JSON.stringify({ error: { code: 403, message: 'PERMISSION_DENIED' } }), {
        status: 403,
      });
    }
    if (url.endsWith('/documents/providers/p-occ')) {
      return new Response(
        JSON.stringify({
          name: 'projects/test-proj/databases/test-db/documents/providers/p-occ',
          updateTime: `2026-12-08T08:00:0${commitAttempts}.000000Z`,
          fields: {
            uid: { stringValue: 'p-occ' },
            verifiedBadge: { booleanValue: false },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/documents:commit')) {
      commitAttempts += 1;
      if (commitAttempts === 1) {
        return new Response(
          JSON.stringify({ error: { code: 400, status: 'FAILED_PRECONDITION' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ writeResults: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
  }) as typeof fetch;

  try {
    const client = new FirestoreRestClient('firebase-user-jwt', {
      projectId: 'test-proj',
      databaseId: 'test-db',
      baseOrigin: 'https://firestore.googleapis.com',
    });
    const store = new FirestoreRestWalletStore(client);

    const out = await store.runTransaction(async (tx) => {
      const snap = await tx.get('providers/p-occ');
      assert.equal(snap.exists, true);
      tx.update('providers/p-occ', { uid: 'p-occ', verifiedBadge: true }, ['updatedAt']);
      tx.create('admin_audit_logs/audit-1', { adminUid: 'a1' }, ['createdAt']);
      return 'ok';
    });

    assert.equal(out, 'ok');
    assert.equal(commitAttempts, 2, 'Should retry once after FAILED_PRECONDITION');
    assert.equal(
      calls.some((c) => c.url.includes(':beginTransaction')),
      false,
      'Must never call IAM-only :beginTransaction with Firebase Auth ID tokens'
    );

    const finalCommit = calls.filter((c) => c.url.endsWith('/documents:commit')).at(-1);
    const parsed = JSON.parse(finalCommit?.body || '{}') as {
      transaction?: string;
      writes?: Array<{ currentDocument?: { updateTime?: string; exists?: boolean } }>;
    };
    assert.equal(parsed.transaction, undefined);
    assert.equal(parsed.writes?.[0]?.currentDocument?.updateTime, '2026-12-08T08:00:01.000000Z');
    assert.equal(parsed.writes?.[1]?.currentDocument?.exists, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});



