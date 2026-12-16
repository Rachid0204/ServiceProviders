import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  InMemoryWalletStore,
  WalletEngineError,
  confirmLeadHireAndReviewTransaction,
  createCardCheckoutSessionRecord,
  resolveCardCheckoutPackAndRef,
  settleCardCheckoutWebhookTransaction,
  unlockLeadTransaction,
} from './walletEngine.ts';
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  issuePhoneOtpChallenge,
  stampVerifiedPhoneCustomClaim,
  verifyPhoneOtpChallenge,
} from './phoneOtpEngine.ts';
import {
  buildDefaultCatalogConfig,
  getActiveCities,
  isCityActiveInCatalog,
  matchesDarijaOrTradeQuery,
} from '../utils/catalogHelpers.ts';
import { filterProviders, type VettedProvider } from '../utils/marketplace.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import {
  HostedMoroccanPspAdapter,
  parsePspWebhookEvent,
  resolvePaymentGatewayAdapter,
} from './paymentGateway.ts';
import { resolveProviderOgMeta } from './ogMeta.ts';

function buildLeadReviewStore() {
  return new InMemoryWalletStore({
    'providers/prov_1': {
      uid: 'prov_1',
      fullNameFr: 'Maâlem Youssef',
      fullNameAr: 'المعلم يوسف',
      category: 'Plomberie',
      ratingAvg: 4,
      reviewCount: 2,
      completedJobs: 3,
      verifiedBadge: true,
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.5883, lng: -7.6325 },
    },
    'providers/prov_other': {
      uid: 'prov_other',
      fullNameFr: 'Maâlem Autre',
      category: 'Plomberie',
      ratingAvg: 5,
      reviewCount: 0,
      completedJobs: 0,
      verifiedBadge: true,
      location: { city: 'Casablanca', quartier: 'Anfa', lat: 33.59, lng: -7.66 },
    },
    'provider_wallets/prov_1': {
      balance: 10,
      artisanRefCode: 'MK-PROV1',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 250,
      proPassExpiresAt: null,
    },
    'leads/lead_1': {
      jobId: 'lead_1',
      jobRef: 'JOB-MKT1',
      clientId: 'client_1',
      category: 'Plomberie',
      trade: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      title: 'Réparation fuite sous évier',
      description: 'Fuite active sous le robinet de cuisine.',
      budgetMad: 350,
      urgency: 'urgent',
      preferredDate: '2026-12-20',
      preferredTimeSlot: '09:00 - 12:00',
      creditCost: 2,
      maxUnlocks: 3,
      unlockedCount: 0,
      unlockedBy: [],
      unlockedAtByUid: {},
      clientPhoneVerified: true,
      status: 'open',
      createdAt: '2026-12-15T10:00:00.000Z',
    },
    'leads/lead_1/private/contact': {
      clientId: 'client_1',
      clientName: 'Nadia Benali',
      clientPhone: '+212661223344',
      clientWhatsapp: '+212661223344',
      exactAddress: '22 Rue Jura, Maârif, Casablanca',
    },
    'jobPosts/lead_1': {
      jobRef: 'JOB-MKT1',
      clientId: 'client_1',
      clientName: 'Nadia Benali',
      clientPhoneMasked: '+212 661 ••• •44',
      title: 'Réparation fuite sous évier',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      description: 'Fuite active sous le robinet de cuisine.',
      budgetMad: 350,
      urgency: 'urgent',
      preferredDate: '2026-12-20',
      preferredTimeSlot: '09:00 - 12:00',
      status: 'open',
      proposalCount: 0,
      createdAt: '2026-12-15T10:00:00.000Z',
    },
  });
}

test('Phase 1: unlockLeadTransaction emits lead_unlocked notification and confirmLeadHireAndReviewTransaction settles atomically & idempotently', async () => {
  const store = buildLeadReviewStore();

  const unlockResult = await unlockLeadTransaction(store, {
    leadId: 'lead_1',
    providerUid: 'prov_1',
  });
  assert.equal(unlockResult.alreadyUnlocked, false);
  assert.equal(unlockResult.newBalance, 8);

  const unlockNotif = store.docs.get('notifications/unlock_lead_1_prov_1');
  assert.ok(unlockNotif, 'unlockLeadTransaction must create client lead_unlocked notification');
  assert.equal(unlockNotif.type, 'lead_unlocked');
  assert.equal(unlockNotif.userId, 'client_1');
  assert.equal(unlockNotif.actorId, 'prov_1');
  assert.equal(unlockNotif.jobId, 'lead_1');

  // Guardrails: non-owner client and non-unlocked provider rejected
  await assert.rejects(
    () =>
      confirmLeadHireAndReviewTransaction(store, {
        leadId: 'lead_1',
        clientUid: 'other_client',
        providerUid: 'prov_1',
        rating: 5,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'FORBIDDEN'
  );

  await assert.rejects(
    () =>
      confirmLeadHireAndReviewTransaction(store, {
        leadId: 'lead_1',
        clientUid: 'client_1',
        providerUid: 'prov_other',
        rating: 5,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'PROVIDER_NOT_UNLOCKED'
  );

  // Refunded provider must also be rejected
  const leadData = store.docs.get('leads/lead_1')!;
  await store.runTransaction(async (tx) => {
    tx.set('leads/lead_refunded', {
      ...leadData,
      unlockedBy: ['prov_other'],
      refundedUids: ['prov_other'],
    });
  });
  await assert.rejects(
    () =>
      confirmLeadHireAndReviewTransaction(store, {
        leadId: 'lead_refunded',
        clientUid: 'client_1',
        providerUid: 'prov_other',
        rating: 5,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'PROVIDER_NOT_UNLOCKED'
  );

  // Happy path atomic hire + review confirmation
  const res = await confirmLeadHireAndReviewTransaction(store, {
    leadId: 'lead_1',
    clientUid: 'client_1',
    providerUid: 'prov_1',
    rating: 5,
    comment: 'Travail très propre et rapide.',
    finalPriceMad: 400,
  });

  assert.equal(res.alreadyCompleted, false);
  assert.equal(res.bookingId, 'lead_lead_1');
  assert.equal(res.reviewId, 'lead_lead_1');
  assert.equal(res.reviewCount, 3);
  assert.equal(res.completedJobs, 4);
  assert.equal(res.ratingAvg, 4.3); // (4 * 2 + 5) / 3 = 4.33 -> 4.3

  const closedLead = store.docs.get('leads/lead_1')!;
  assert.equal(closedLead.status, 'closed');
  assert.equal(closedLead.hiredProviderId, 'prov_1');
  assert.equal(closedLead.hiredBookingId, 'lead_lead_1');

  const assignedJob = store.docs.get('jobPosts/lead_1')!;
  assert.equal(assignedJob.status, 'assigned');
  assert.equal(assignedJob.assignedProviderId, 'prov_1');
  assert.equal(assignedJob.assignedBookingId, 'lead_lead_1');

  const booking = store.docs.get('bookings/lead_lead_1')!;
  assert.equal(booking.status, 'reviewed');
  assert.equal(booking.paymentMethod, 'cash_on_completion');
  assert.equal(booking.paymentStatus, 'paid');
  assert.equal(booking.estimatedMad, 400);
  assert.equal(booking.leadId, 'lead_1');

  const review = store.docs.get('reviews/lead_lead_1')!;
  assert.equal(review.rating, 5);
  assert.equal(review.providerId, 'prov_1');

  const reviewNotif = store.docs.get('notifications/review_lead_lead_1')!;
  assert.equal(reviewNotif.type, 'review_received');
  assert.equal(reviewNotif.bookingId, 'lead_lead_1');

  // Idempotent second call
  const replay = await confirmLeadHireAndReviewTransaction(store, {
    leadId: 'lead_1',
    clientUid: 'client_1',
    providerUid: 'prov_1',
    rating: 5,
  });
  assert.equal(replay.alreadyCompleted, true);
  assert.equal(store.docs.get('providers/prov_1')!.reviewCount, 3);
  assert.equal(store.docs.get('providers/prov_1')!.completedJobs, 4);
});

test('Phase 2: WhatsApp OTP issue/verify rate limits, attempt persistence, expiry, and custom claim preservation', async () => {
  const store = new InMemoryWalletStore();
  const secret = 'test-otp-hmac-secret-32chars-minimum!!';
  const baseTime = 1_700_000_000_000;

  const issued = await issuePhoneOtpChallenge(store, {
    uid: 'user_otp_1',
    rawPhone: '0661234567',
    secret,
    nowMs: baseTime,
  });
  assert.equal(issued.phoneE164, '+212661234567');
  assert.match(issued.code, /^\d{6}$/);

  // 60s resend cooldown enforced
  await assert.rejects(
    () =>
      issuePhoneOtpChallenge(store, {
        uid: 'user_otp_1',
        rawPhone: '+212661234567',
        secret,
        nowMs: baseTime + 15_000,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_COOLDOWN'
  );

  // Wrong code increments persisted attempt counter outside rolled-back error
  const wrongCode = issued.code === '000000' ? '999999' : '000000';
  await assert.rejects(
    () =>
      verifyPhoneOtpChallenge(store, {
        uid: 'user_otp_1',
        rawPhone: '0661234567',
        code: wrongCode,
        secret,
        nowMs: baseTime + 5_000,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_INVALID_CODE'
  );
  assert.equal(store.docs.get('phone_otp_challenges/user_otp_1')!.attempts, 1);

  // Valid code succeeds & blocks replay
  const verified = await verifyPhoneOtpChallenge(store, {
    uid: 'user_otp_1',
    rawPhone: '+212661234567',
    code: issued.code,
    secret,
    nowMs: baseTime + 10_000,
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.phoneE164, '+212661234567');

  await assert.rejects(
    () =>
      verifyPhoneOtpChallenge(store, {
        uid: 'user_otp_1',
        rawPhone: '+212661234567',
        code: issued.code,
        secret,
        nowMs: baseTime + 12_000,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_ALREADY_USED'
  );

  // Brute force max-attempts lockout + hourly cap + expiry check on second user
  let latestTime = baseTime;
  let lastIssuedCode = '';
  for (let i = 0; i < 5; i++) {
    latestTime += OTP_RESEND_COOLDOWN_MS + 1000;
    const challenge = await issuePhoneOtpChallenge(store, {
      uid: 'user_otp_2',
      rawPhone: '0661998877',
      secret,
      nowMs: latestTime,
    });
    lastIssuedCode = challenge.code;
  }

  // 6th challenge within same hour rejected
  await assert.rejects(
    () =>
      issuePhoneOtpChallenge(store, {
        uid: 'user_otp_2',
        rawPhone: '0661998877',
        secret,
        nowMs: latestTime + OTP_RESEND_COOLDOWN_MS + 1000,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_HOURLY_LIMIT'
  );

  // Exhaust max attempts
  const badCode = lastIssuedCode === '111111' ? '222222' : '111111';
  for (let a = 0; a < OTP_MAX_ATTEMPTS; a++) {
    await assert.rejects(
      () =>
        verifyPhoneOtpChallenge(store, {
          uid: 'user_otp_2',
          rawPhone: '0661998877',
          code: badCode,
          secret,
          nowMs: latestTime + 2000,
        }),
      (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_INVALID_CODE'
    );
  }
  await assert.rejects(
    () =>
      verifyPhoneOtpChallenge(store, {
        uid: 'user_otp_2',
        rawPhone: '0661998877',
        code: lastIssuedCode,
        secret,
        nowMs: latestTime + 3000,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_MAX_ATTEMPTS'
  );

  // Expiry check on third user
  const expChallenge = await issuePhoneOtpChallenge(store, {
    uid: 'user_otp_exp',
    rawPhone: '0661554433',
    secret,
    nowMs: baseTime,
  });
  await assert.rejects(
    () =>
      verifyPhoneOtpChallenge(store, {
        uid: 'user_otp_exp',
        rawPhone: '0661554433',
        code: expChallenge.code,
        secret,
        nowMs: baseTime + OTP_TTL_MS + 1,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'OTP_EXPIRED'
  );

  // stampVerifiedPhoneCustomClaim preserves existing admin/adminRole claims
  let capturedCustomAttributes: string | null = null;
  const mockFetch: typeof fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith('/accounts:lookup')) {
      return new Response(
        JSON.stringify({
          users: [
            {
              localId: 'admin_client',
              customAttributes: JSON.stringify({ admin: true, adminRole: 'super_admin' }),
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    const updatePayload = JSON.parse(String(init?.body || '{}')) as { customAttributes?: string };
    capturedCustomAttributes = updatePayload.customAttributes ?? null;
    return new Response(JSON.stringify({ localId: 'admin_client' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const stamped = await stampVerifiedPhoneCustomClaim({
    projectId: 'proj-test',
    accessToken: 'sa-token',
    uid: 'admin_client',
    phoneE164: '+212661234567',
    fetchFn: mockFetch,
    nowMs: 1_700_000_000_000,
  });
  const parsedClaims = JSON.parse(stamped.customAttributesJson) as Record<string, unknown>;
  assert.equal(parsedClaims.admin, true);
  assert.equal(parsedClaims.adminRole, 'super_admin');
  assert.equal(parsedClaims.phoneVerifiedE164, '+212661234567');
  assert.equal(parsedClaims.phoneVerifiedAt, 1_700_000_000);
  assert.ok(typeof capturedCustomAttributes === 'string');
});

test('Phase 3: Darija catalog search and Geo-Fence active city filtering', () => {
  const catalog = buildDefaultCatalogConfig();
  assert.equal(matchesDarijaOrTradeQuery('Plomberie', 'qadus', catalog), true);
  assert.equal(matchesDarijaOrTradeQuery('Plomberie', 'روبيني', catalog), true);
  assert.equal(matchesDarijaOrTradeQuery('Électricité', 'trisyan', catalog), true);
  assert.equal(matchesDarijaOrTradeQuery('Peinture', 'sbagh', catalog), true);
  assert.equal(matchesDarijaOrTradeQuery('Serrurerie', 'sarout', catalog), true);
  assert.equal(matchesDarijaOrTradeQuery('Électroménager', 'tllaja', catalog), true);

  const geofencedCatalog = {
    ...catalog,
    cities: catalog.cities.map((c) => ({
      ...c,
      active: c.id === 'Casablanca' || c.id === 'Rabat',
    })),
  };

  assert.deepEqual(getActiveCities(geofencedCatalog), ['Casablanca', 'Rabat']);
  assert.equal(isCityActiveInCatalog('Casablanca', geofencedCatalog), true);
  assert.equal(isCityActiveInCatalog('Marrakech', geofencedCatalog), false);

  const filtered = filterProviders(VETTED_PROVIDERS, {
    searchQuery: 'qadus',
    city: 'ALL',
    category: 'ALL',
    verifiedOnly: false,
    availableNowOnly: false,
    sortBy: 'recommended',
    catalog: geofencedCatalog,
  });
  assert.ok(filtered.length >= 1, 'Darija query qadus should match Casa/Rabat Plomberie providers');
  assert.ok(
    filtered.every(
      (p: VettedProvider) => p.location.city === 'Casablanca' || p.location.city === 'Rabat'
    ),
    'ALL city browsing should respect geo-fenced active cities'
  );
  assert.ok(
    filtered.every((p: VettedProvider) => p.category === 'Plomberie'),
    'Darija query qadus should filter to Plomberie trade'
  );
});

test('Phase 4: HostedMoroccanPspAdapter HMAC signatures & idempotent card checkout settlement', async () => {
  const disabledAdapter = resolvePaymentGatewayAdapter({});
  assert.equal(disabledAdapter.isEnabled, false);

  const webhookSecret = 'super-secret-psp-webhook-key-2026!';
  const enabledAdapter = resolvePaymentGatewayAdapter({
    PSP_PROVIDER: 'payzone',
    PSP_CHECKOUT_BASE_URL: 'https://checkout.payzone.ma/pay',
    PSP_WEBHOOK_SECRET: webhookSecret,
  });
  assert.equal(enabledAdapter.isEnabled, true);
  assert.equal(enabledAdapter.providerName, 'payzone');
  assert.ok(enabledAdapter instanceof HostedMoroccanPspAdapter);

  const store = new InMemoryWalletStore();
  const packInfo = await resolveCardCheckoutPackAndRef(store, {
    uid: 'maalem_card_1',
    packId: 'artisan',
  });
  assert.equal(packInfo.packId, 'artisan');
  assert.equal(packInfo.amountMAD, 250);
  assert.equal(packInfo.creditsToGrant, 30);

  const session = await enabledAdapter.createCheckoutSession({
    uid: 'maalem_card_1',
    artisanRefCode: packInfo.artisanRefCode,
    packId: packInfo.packId,
    amountMAD: packInfo.amountMAD,
    creditsToGrant: packInfo.creditsToGrant,
    returnUrl: 'https://moulkhedma.ma/dashboard/provider?tab=wallet&topup=paid',
    cancelUrl: 'https://moulkhedma.ma/dashboard/provider?tab=wallet&topup=cancelled',
    idempotencyKey: 'idem_card_1',
  });
  assert.ok(session.checkoutUrl.startsWith('https://checkout.payzone.ma/pay?'));

  await createCardCheckoutSessionRecord(store, {
    sessionId: session.sessionId,
    uid: 'maalem_card_1',
    artisanRefCode: packInfo.artisanRefCode,
    packId: packInfo.packId,
    amountMAD: packInfo.amountMAD,
    creditsToGrant: packInfo.creditsToGrant,
    provider: session.provider,
  });

  const payloadObj = {
    sessionId: session.sessionId,
    uid: 'maalem_card_1',
    packId: 'artisan',
    amountMAD: 250,
    creditsToGrant: 30,
    providerRef: 'PZ-998877',
    status: 'paid',
  };
  const rawPayload = JSON.stringify(payloadObj);
  const validSig = crypto.createHmac('sha256', webhookSecret).update(rawPayload).digest('hex');

  assert.equal(enabledAdapter.verifyWebhookSignature(rawPayload, validSig), true);
  assert.equal(enabledAdapter.verifyWebhookSignature(rawPayload, `sha256=${validSig}`), true);
  assert.equal(enabledAdapter.verifyWebhookSignature(rawPayload, 'deadbeef'), false);

  const parsed = parsePspWebhookEvent(rawPayload);
  assert.ok(parsed);
  const firstSettle = await settleCardCheckoutWebhookTransaction(store, {
    sessionId: parsed.sessionId,
    uid: parsed.uid,
    amountMAD: parsed.amountMAD,
    status: parsed.status,
    providerRef: parsed.providerRef,
  });
  assert.equal(firstSettle.settled, true);
  assert.equal(firstSettle.alreadySettled, false);
  assert.equal(firstSettle.creditsGranted, 30);
  assert.equal(firstSettle.newBalance, 30);

  const ledgerDoc = store.docs.get(`wallet_ledger/card_topup_${session.sessionId}`)!;
  assert.equal(ledgerDoc.type, 'topup_card');
  assert.equal(ledgerDoc.amount, 30);

  const topupDoc = store.docs.get(`topup_requests/card_${session.sessionId}`)!;
  assert.equal(topupDoc.method, 'card');
  assert.equal(topupDoc.status, 'approved');

  // Replay webhook must be idempotent
  const replaySettle = await settleCardCheckoutWebhookTransaction(store, {
    sessionId: parsed.sessionId,
    uid: parsed.uid,
    amountMAD: parsed.amountMAD,
    status: parsed.status,
  });
  assert.equal(replaySettle.alreadySettled, true);
  assert.equal(replaySettle.creditsGranted, 0);
  assert.equal(replaySettle.newBalance, 30);

  // Failed checkout session does not credit wallet
  await createCardCheckoutSessionRecord(store, {
    sessionId: 'psp_failed_1',
    uid: 'maalem_card_1',
    artisanRefCode: packInfo.artisanRefCode,
    packId: 'depart',
    amountMAD: 99,
    creditsToGrant: 10,
    provider: 'payzone',
  });
  const failedRes = await settleCardCheckoutWebhookTransaction(store, {
    sessionId: 'psp_failed_1',
    uid: 'maalem_card_1',
    amountMAD: 99,
    status: 'failed',
  });
  assert.equal(failedRes.settled, false);
  assert.equal(failedRes.creditsGranted, 0);
  assert.equal(store.docs.get('provider_wallets/maalem_card_1')!.balance, 30);
});

test('Phase 5: ogMeta gates seeded demo VETTED_PROVIDERS fallback in production', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAllowDemo = process.env.ALLOW_DEMO_PROVIDERS;

  try {
    process.env.NODE_ENV = 'production';
    delete process.env.ALLOW_DEMO_PROVIDERS;

    const prodMeta = await resolveProviderOgMeta(
      'maalem-driss-casa',
      'https://moulkhedma.ma',
      async () => null
    );
    assert.equal(prodMeta.ogType, 'website');
    assert.equal(prodMeta.canonicalUrl, 'https://moulkhedma.ma/services');

    process.env.ALLOW_DEMO_PROVIDERS = 'true';
    const allowedDemoMeta = await resolveProviderOgMeta(
      'maalem-driss-casa',
      'https://moulkhedma.ma',
      async () => null
    );
    assert.equal(allowedDemoMeta.ogType, 'profile');
    assert.ok(allowedDemoMeta.title.includes('Maâlem Driss'));
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;

    if (prevAllowDemo === undefined) delete process.env.ALLOW_DEMO_PROVIDERS;
    else process.env.ALLOW_DEMO_PROVIDERS = prevAllowDemo;
  }
});
