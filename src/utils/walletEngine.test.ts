import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREDIT_PACKS,
  MAX_LEAD_UNLOCKS,
  WELCOME_BONUS_CREDITS,
  StubPaymentGatewayAdapter,
  buildTopupReceiptWhatsAppUrl,
  canAccessUrgentLeadNow,
  computeLeadCreditCost,
  computePricePerCreditMad,
  generateArtisanRefCode,
  isProPassActive,
  isUnreachableFlagWindowOpen,
  isValidArtisanRefCodeFormat,
} from '../config/pricing.ts';
import {
  InMemoryWalletStore,
  WalletEngineError,
  approveTopupTransaction,
  createTopupRequestTransaction,
  flagLeadUnreachableTransaction,
  grantWelcomeBonusTransaction,
  refundLeadTransaction,
  rejectTopupTransaction,
  unlockLeadTransaction,
} from '../server/walletEngine.ts';

test('Dynamic creditCost tiers cover small repair, standard, urgent SOS 24h, and large projects', () => {
  assert.equal(computeLeadCreditCost({ budgetMad: 200, urgency: 'this_week' }), 1);
  assert.equal(computeLeadCreditCost({ budgetMad: 300, urgency: 'flexible' }), 1);
  assert.equal(computeLeadCreditCost({ budgetMad: 500, urgency: 'this_week' }), 2);
  assert.equal(computeLeadCreditCost({ budgetMad: 400, urgency: 'urgent' }), 2);
  assert.equal(computeLeadCreditCost({ budgetMad: 800, urgency: 'urgent' }), 3);
  assert.equal(computeLeadCreditCost({ budgetMad: 2000, urgency: 'this_week' }), 5);
  assert.equal(computeLeadCreditCost({ budgetMad: 4500, urgency: 'urgent' }), 5);
});

test('Prepaid packs, MK-XXXX reference codes, WhatsApp receipt URLs, and Pro Pass helpers', () => {
  assert.equal(CREDIT_PACKS.length, 3);
  assert.equal(CREDIT_PACKS[0].priceMad, 100);
  assert.equal(CREDIT_PACKS[0].credits, 10);
  assert.equal(CREDIT_PACKS[1].priceMad, 250);
  assert.equal(CREDIT_PACKS[1].credits, 30);
  assert.equal(CREDIT_PACKS[1].popular, true);
  assert.equal(CREDIT_PACKS[2].priceMad, 500);
  assert.equal(CREDIT_PACKS[2].credits, 70);
  assert.equal(computePricePerCreditMad(CREDIT_PACKS[0]), 10);

  const codeA = generateArtisanRefCode('provider_hassan_casa');
  const codeB = generateArtisanRefCode('provider_hassan_casa');
  assert.equal(codeA, codeB);
  assert.equal(isValidArtisanRefCodeFormat(codeA), true);

  const waUrl = buildTopupReceiptWhatsAppUrl({
    supportPhone: '+212661223344',
    artisanRefCode: codeA,
    packId: 'artisan',
    amountMAD: 250,
    creditsToGrant: 30,
    method: 'cashplus',
    lang: 'fr',
  });
  assert.ok(waUrl.startsWith('https://wa.me/212661223344?text='));
  assert.ok(decodeURIComponent(waUrl).includes(codeA));

  const now = Date.parse('2026-06-01T12:00:00.000Z');
  assert.equal(isProPassActive('2026-07-01T12:00:00.000Z', now), true);
  assert.equal(isProPassActive('2026-05-01T12:00:00.000Z', now), false);
  assert.equal(
    canAccessUrgentLeadNow({
      urgency: 'urgent',
      createdAtIso: '2026-06-01T11:58:00.000Z',
      proPassExpiresAtIso: null,
      proPassFeatureEnabled: true,
      nowMs: now,
    }),
    false
  );
  assert.equal(
    canAccessUrgentLeadNow({
      urgency: 'urgent',
      createdAtIso: '2026-06-01T11:58:00.000Z',
      proPassExpiresAtIso: '2026-07-01T12:00:00.000Z',
      proPassFeatureEnabled: true,
      nowMs: now,
    }),
    true
  );

  const stub = new StubPaymentGatewayAdapter();
  assert.equal(stub.isEnabled, false);
  assert.equal(stub.verifyWebhookSignature('{}', 'sig'), false);
});

test('grantWelcomeBonusTransaction credits +3 once and is strictly idempotent', async () => {
  const store = new InMemoryWalletStore();
  const first = await grantWelcomeBonusTransaction(store, {
    providerUid: 'maalem_1',
    adminUid: 'admin_1',
  });
  assert.equal(first.granted, true);
  assert.equal(first.creditsGranted, WELCOME_BONUS_CREDITS);
  assert.equal(first.newBalance, 3);

  const second = await grantWelcomeBonusTransaction(store, {
    providerUid: 'maalem_1',
    adminUid: 'admin_1',
  });
  assert.equal(second.granted, false);
  assert.equal(second.creditsGranted, 0);
  assert.equal(second.newBalance, 3);

  const ledgerDoc = await store.getDocument('wallet_ledger/welcome_bonus_maalem_1');
  assert.equal(ledgerDoc.exists, true);
  assert.equal(ledgerDoc.data?.amount, 3);
});

test('Stage 1 top-up request creation, admin approval, double-approve guard, and rejection', async () => {
  const store = new InMemoryWalletStore();
  const req = await createTopupRequestTransaction(store, {
    uid: 'maalem_2',
    packId: 'artisan',
    method: 'cashplus',
    receiptUrl: 'https://example.com/receipt.jpg',
    providerName: 'Maâlem Youssef',
    reqId: 'req_001',
  });
  assert.equal(req.status, 'pending');
  assert.equal(req.amountMAD, 250);
  assert.equal(req.creditsToGrant, 30);

  const approved = await approveTopupTransaction(store, {
    reqId: 'req_001',
    adminUid: 'admin_1',
  });
  assert.equal(approved.status, 'approved');
  assert.equal(approved.creditsGranted, 30);
  assert.equal(approved.newBalance, 30);

  const wallet = await store.getDocument('provider_wallets/maalem_2');
  assert.equal(wallet.data?.balance, 30);
  assert.equal(wallet.data?.totalPurchasedMAD, 250);

  await assert.rejects(
    () => approveTopupTransaction(store, { reqId: 'req_001', adminUid: 'admin_1' }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'TOPUP_ALREADY_REVIEWED'
  );

  // Rejection flow
  await createTopupRequestTransaction(store, {
    uid: 'maalem_2',
    packId: 'depart',
    method: 'virement',
    reqId: 'req_002',
  });
  const rejected = await rejectTopupTransaction(store, {
    reqId: 'req_002',
    adminUid: 'admin_1',
    reason: 'Reçu illisible',
  });
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.creditsGranted, 0);
});

test('unlockLeadTransaction enforces CIN gate, balance, idempotency, and 3-artisan cap auto-close', async () => {
  const store = new InMemoryWalletStore({
    'providers/maalem_unverified': { verifiedBadge: false },
    'providers/maalem_1': { verifiedBadge: true },
    'providers/maalem_2': { verifiedBadge: true },
    'providers/maalem_3': { verifiedBadge: true },
    'providers/maalem_4': { verifiedBadge: true },
    'provider_wallets/maalem_1': {
      balance: 1,
      artisanRefCode: 'MK-1001A',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 0,
      proPassExpiresAt: null,
    },
    'provider_wallets/maalem_2': {
      balance: 10,
      artisanRefCode: 'MK-1002B',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 100,
      proPassExpiresAt: null,
    },
    'provider_wallets/maalem_3': {
      balance: 10,
      artisanRefCode: 'MK-1003C',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 100,
      proPassExpiresAt: null,
    },
    'provider_wallets/maalem_4': {
      balance: 10,
      artisanRefCode: 'MK-1004D',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 100,
      proPassExpiresAt: null,
    },
    'leads/lead_01': {
      clientId: 'client_1',
      jobRef: 'JOB-101',
      title: 'Fuite tuyau cuisine',
      trade: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      description: 'Fuite sous évier urgente',
      photos: [],
      budgetMad: 500,
      urgency: 'this_week',
      preferredDate: '2026-06-05',
      preferredTimeSlot: '09:00 - 12:00',
      creditCost: 2,
      unlockedCount: 0,
      maxUnlocks: MAX_LEAD_UNLOCKS,
      unlockedBy: [],
      status: 'open',
      clientPhoneVerified: true,
      createdAt: '2026-06-01T10:00:00.000Z',
    },
    'leads/lead_01/private/contact': {
      clientId: 'client_1',
      clientName: 'Salma Bennani',
      clientPhone: '+212661998877',
      clientWhatsapp: '+212661998877',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
  });

  // 1. Unverified CIN blocked
  await assert.rejects(
    () => unlockLeadTransaction(store, { leadId: 'lead_01', providerUid: 'maalem_unverified' }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'CIN_NOT_VERIFIED'
  );

  // 2. Insufficient balance blocked
  await assert.rejects(
    () => unlockLeadTransaction(store, { leadId: 'lead_01', providerUid: 'maalem_1' }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'INSUFFICIENT_CREDITS'
  );

  // Top up maalem_1 so all 3 artisans can unlock
  store.docs.get('provider_wallets/maalem_1')!.balance = 5;

  // 3. First unlock succeeds & returns private contact
  const u1 = await unlockLeadTransaction(store, {
    leadId: 'lead_01',
    providerUid: 'maalem_1',
    nowIso: '2026-06-01T11:00:00.000Z',
  });
  assert.equal(u1.alreadyUnlocked, false);
  assert.equal(u1.creditCostCharged, 2);
  assert.equal(u1.newBalance, 3);
  assert.equal(u1.unlockedCount, 1);
  assert.equal(u1.leadStatus, 'open');
  assert.equal(u1.contact.clientPhone, '+212661998877');

  // 4. Idempotent retry by maalem_1 charges 0 extra credits
  const u1Retry = await unlockLeadTransaction(store, {
    leadId: 'lead_01',
    providerUid: 'maalem_1',
  });
  assert.equal(u1Retry.alreadyUnlocked, true);
  assert.equal(u1Retry.creditCostCharged, 0);
  assert.equal(u1Retry.newBalance, 3);

  // 5. Second & third unlocks fill the 3-artisan cap and auto-close lead
  await unlockLeadTransaction(store, {
    leadId: 'lead_01',
    providerUid: 'maalem_2',
    nowIso: '2026-06-01T11:10:00.000Z',
  });
  const u3 = await unlockLeadTransaction(store, {
    leadId: 'lead_01',
    providerUid: 'maalem_3',
    nowIso: '2026-06-01T11:20:00.000Z',
  });
  assert.equal(u3.unlockedCount, 3);
  assert.equal(u3.leadStatus, 'closed_to_quotes');

  // 6. Fourth artisan is strictly blocked by 3-artisan cap
  await assert.rejects(
    () => unlockLeadTransaction(store, { leadId: 'lead_01', providerUid: 'maalem_4' }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'LEAD_CLOSED_OR_FULL'
  );

  // 7. Unreachable phone flagging (12h window) + idempotent credit refund protection
  const nowWithin12h = Date.parse('2026-06-01T15:00:00.000Z');
  const nowAfter12h = Date.parse('2026-06-02T05:00:00.000Z');
  assert.equal(isUnreachableFlagWindowOpen('2026-06-01T11:00:00.000Z', nowWithin12h), true);
  assert.equal(isUnreachableFlagWindowOpen('2026-06-01T11:00:00.000Z', nowAfter12h), false);

  await assert.rejects(
    () =>
      flagLeadUnreachableTransaction(store, {
        leadId: 'lead_01',
        providerUid: 'maalem_1',
        nowMs: nowAfter12h,
      }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'FLAG_WINDOW_EXPIRED'
  );

  const f1 = await flagLeadUnreachableTransaction(store, {
    leadId: 'lead_01',
    providerUid: 'maalem_1',
    nowMs: nowWithin12h,
  });
  assert.equal(f1.flaggedCount, 1);
  assert.equal(f1.eligibleForRefund, false);

  const f2 = await flagLeadUnreachableTransaction(store, {
    leadId: 'lead_01',
    providerUid: 'maalem_2',
    nowMs: nowWithin12h,
  });
  assert.equal(f2.flaggedCount, 2);
  assert.equal(f2.eligibleForRefund, true);

  // Admin refund returns credits to all 3 unlocked artisans once
  const refund1 = await refundLeadTransaction(store, {
    leadId: 'lead_01',
    adminUid: 'admin_1',
    reason: 'Numéro injoignable confirmé par 2 artisans',
  });
  assert.equal(refund1.refundedProviderUids.length, 3);
  assert.equal(refund1.totalCreditsRefunded, 6);
  assert.equal(store.docs.get('provider_wallets/maalem_1')?.balance, 5);
  assert.equal(store.docs.get('provider_wallets/maalem_2')?.balance, 10);
  assert.equal(store.docs.get('provider_wallets/maalem_3')?.balance, 10);

  // Second refund attempt is strictly idempotent (0 extra credits)
  const refund2 = await refundLeadTransaction(store, {
    leadId: 'lead_01',
    adminUid: 'admin_1',
  });
  assert.equal(refund2.refundedProviderUids.length, 0);
  assert.equal(refund2.totalCreditsRefunded, 0);
});

test('Stage 1 vs Stage 2 requireClientPhoneOtp controls email/Google lead unlock cleanly', async () => {
  const store = new InMemoryWalletStore({
    'providers/maalem_1': { verifiedBadge: true },
    'provider_wallets/maalem_1': {
      balance: 10,
      artisanRefCode: 'MK-7001A',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 100,
      proPassExpiresAt: null,
    },
    'leads/lead_email_1': {
      clientId: 'client_email',
      jobRef: 'JOB-EM1',
      title: 'Installation chauffe-eau',
      trade: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Anfa',
      description: 'Remplacement chauffe-eau 80L.',
      photos: [],
      budgetMad: 600,
      urgency: 'this_week',
      preferredDate: '2026-06-08',
      preferredTimeSlot: '09:00 - 12:00',
      creditCost: 2,
      unlockedCount: 0,
      maxUnlocks: 3,
      unlockedBy: [],
      status: 'open',
      clientPhoneVerified: false,
      createdAt: '2026-06-01T10:00:00.000Z',
    },
    'leads/lead_email_1/private/contact': {
      clientId: 'client_email',
      clientName: 'Yasmine Idrissi',
      clientPhone: '+212661554433',
      clientWhatsapp: '+212661554433',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
    'leads/lead_email_2': {
      clientId: 'client_email',
      jobRef: 'JOB-EM2',
      title: 'Dépannage prise salon',
      trade: 'Électricité',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      description: 'Prise murale à remplacer.',
      photos: [],
      budgetMad: 250,
      urgency: 'flexible',
      preferredDate: '2026-06-09',
      preferredTimeSlot: '14:00 - 17:00',
      creditCost: 1,
      unlockedCount: 0,
      maxUnlocks: 3,
      unlockedBy: [],
      status: 'open',
      clientPhoneVerified: false,
      createdAt: '2026-06-01T11:00:00.000Z',
    },
    'leads/lead_email_2/private/contact': {
      clientId: 'client_email',
      clientName: 'Yasmine Idrissi',
      clientPhone: '+212661554433',
      clientWhatsapp: '+212661554433',
      updatedAt: '2026-06-01T11:00:00.000Z',
    },
  });

  // Stage 1 default (feature_flags absent -> requireClientPhoneOtp = false): unlock succeeds
  const stage1Unlock = await unlockLeadTransaction(store, {
    leadId: 'lead_email_1',
    providerUid: 'maalem_1',
  });
  assert.equal(stage1Unlock.creditCostCharged, 2);
  assert.equal(stage1Unlock.newBalance, 8);
  assert.equal(stage1Unlock.contact.clientPhone, '+212661554433');

  // Stage 2 strict (feature_flags.requireClientPhoneOtp = true): unverified lead rejected
  store.docs.set('system_config/feature_flags', { requireClientPhoneOtp: true });
  await assert.rejects(
    () => unlockLeadTransaction(store, { leadId: 'lead_email_2', providerUid: 'maalem_1' }),
    (err: unknown) => err instanceof WalletEngineError && err.code === 'CLIENT_PHONE_UNVERIFIED'
  );
});

test('createTopupRequestTransaction and grantWelcomeBonusTransaction honor dynamic system_config/pricing', async () => {
  const store = new InMemoryWalletStore({
    'system_config/pricing': {
      welcomeBonusCredits: 5,
      maxLeadUnlocks: 4,
      packs: [
        { id: 'depart', priceMad: 120, credits: 12 },
        { id: 'artisan', priceMad: 280, credits: 35 },
        { id: 'equipe', priceMad: 550, credits: 80 },
      ],
    },
  });

  const bonus = await grantWelcomeBonusTransaction(store, {
    providerUid: 'maalem_dyn',
    adminUid: 'admin_1',
  });
  assert.equal(bonus.granted, true);
  assert.equal(bonus.creditsGranted, 5);
  assert.equal(bonus.newBalance, 5);

  const req = await createTopupRequestTransaction(store, {
    uid: 'maalem_dyn',
    packId: 'artisan',
    method: 'virement',
    reqId: 'req_dyn_1',
  });
  assert.equal(req.amountMAD, 280);
  assert.equal(req.creditsToGrant, 35);
});

