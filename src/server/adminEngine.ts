import {
  PRO_PASS_CONFIG,
  generateArtisanRefCode,
  resolveWelcomeBonusCredits,
  type DynamicPricingConfigInput,
} from '../config/pricing.ts';
import type {
  AdminAuditActionType,
  AdminOverviewMetricsResponse,
  AdminRole,
  AdminTimeRange,
  AdminUserStatusPatchPayload,
  AdminUserStatusPatchResult,
  AdminVerificationActionResult,
  AdminWalletAdjustResult,
  CinRejectionReasonCode,
  SystemConfigSectionId,
} from '../types/admin.ts';
import type {
  LeadRecord,
  LeadRefundResult,
  ProviderWallet,
  TopupDecisionResult,
  TopupRequest,
  WalletLedgerEntry,
  WalletLedgerType,
} from '../types/wallet.ts';
import {
  build14DayLeadsVsUnlocksTrend,
  buildCityTradeSupplyDemand,
  computeAdminOverviewKpis,
  computeAdminSlaAlerts,
} from '../utils/adminDashboardHelpers.ts';
import type {
  JobUrgency,
  MoroccanCity,
  ProviderKycDocumentRecord,
  ServiceCategory,
  TimeSlot,
  VettedProvider,
} from '../utils/marketplace.ts';
import {
  asFirestoreTimestamp,
  type FirestoreRestClient,
} from './firestoreRestClient.ts';
import {
  WalletEngineError,
  approveTopupTransaction,
  refundLeadTransaction,
  rejectTopupTransaction,
  type WalletStoreAdapter,
} from './walletEngine.ts';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function assertValidId(value: string, fieldName: string): string {
  const trimmed = (value || '').trim();
  if (!VALID_ID_RE.test(trimmed)) {
    throw new WalletEngineError(400, 'INVALID_ID', `Invalid ${fieldName}.`);
  }
  return trimmed;
}

function preserveTimestampField(value: unknown): unknown {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return asFirestoreTimestamp(value);
  }
  return value;
}

const ALLOWED_PROVIDER_KEYS = new Set([
  'uid',
  'fullNameFr',
  'fullNameAr',
  'category',
  'bioFr',
  'bioAr',
  'hourlyRateMAD',
  'fixedVisitFeeMAD',
  'experienceYears',
  'skills',
  'portfolioImages',
  'portfolioGallery',
  'ratingAvg',
  'reviewCount',
  'isAvailableNow',
  'verifiedBadge',
  'cinStatus',
  'ofpptVerified',
  'phoneMasked',
  'whatsappAlertsOptIn',
  'serviceNeighborhoods',
  'serviceRadiusKm',
  'diplomaFr',
  'diplomaAr',
  'completedJobs',
  'responseMinutes',
  'lastCompletedBookingId',
  'lastReviewBookingId',
  'location',
  'createdAt',
]);

const ALLOWED_USER_KEYS = new Set([
  'uid',
  'role',
  'fullName',
  'phone',
  'city',
  'neighborhood',
  'languagePref',
  'verifiedBadge',
  'specialty',
  'hourlyRateMad',
  'bio',
  'accountStatus',
  'suspensionReason',
  'termsAcceptedAt',
  'createdAt',
]);

const ALLOWED_KYC_KEYS = new Set([
  'uid',
  'cinNumberMasked',
  'cinFrontUrl',
  'cinBackUrl',
  'certificateUrl',
  'businessLicenseUrl',
  'status',
  'rejectionReason',
  'reviewedByUid',
  'submittedAt',
]);

const ALLOWED_PRIVATE_PROFILE_KEYS = new Set([
  'uid',
  'phone',
  'withdrawableBalanceMad',
  'cinRejectionReason',
  'cinRejectionNote',
]);

function pickAllowedFields(
  source: Record<string, unknown>,
  allowed: Set<string>,
  omitNullOptional = true
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(source)) {
    if (!allowed.has(k) || v === undefined) continue;
    if (omitNullOptional && v === null) continue;
    out[k] = v;
  }
  return out;
}

function sanitizeKycForUpdate(
  existing: Record<string, unknown>,
  overrides: Record<string, unknown>
): Record<string, unknown> {
  const next = pickAllowedFields({ ...existing, ...overrides }, ALLOWED_KYC_KEYS);
  if (typeof next.certificateUrl === 'string' && !next.certificateUrl.startsWith('https://')) {
    delete next.certificateUrl;
  }
  if (
    typeof next.businessLicenseUrl === 'string' &&
    !next.businessLicenseUrl.startsWith('https://')
  ) {
    delete next.businessLicenseUrl;
  }
  if (next.submittedAt !== undefined) {
    next.submittedAt = preserveTimestampField(next.submittedAt);
  }
  return next;
}

function sanitizeProviderForUpdate(
  existing: Record<string, unknown>,
  overrides: Record<string, unknown>
): Record<string, unknown> {
  const next = pickAllowedFields({ ...existing, ...overrides }, ALLOWED_PROVIDER_KEYS);
  if (next.createdAt !== undefined) {
    next.createdAt = preserveTimestampField(next.createdAt);
  }
  for (const intKey of [
    'hourlyRateMAD',
    'fixedVisitFeeMAD',
    'experienceYears',
    'reviewCount',
    'completedJobs',
    'responseMinutes',
    'serviceRadiusKm',
  ]) {
    if (typeof next[intKey] === 'number' && Number.isFinite(next[intKey] as number)) {
      next[intKey] = Math.round(next[intKey] as number);
    }
  }
  if (next.location && typeof next.location === 'object' && !Array.isArray(next.location)) {
    const loc = next.location as Record<string, unknown>;
    next.location = {
      lat: Number(loc.lat ?? 33.5731),
      lng: Number(loc.lng ?? -7.5898),
      city: String(loc.city ?? 'Casablanca'),
      quartier: String(loc.quartier ?? 'Centre'),
    };
  }
  return next;
}

function sanitizeUserForUpdate(
  existing: Record<string, unknown>,
  overrides: Record<string, unknown>
): Record<string, unknown> {
  const next = pickAllowedFields({ ...existing, ...overrides }, ALLOWED_USER_KEYS);
  if (next.createdAt !== undefined) {
    next.createdAt = preserveTimestampField(next.createdAt);
  }
  if (next.termsAcceptedAt !== undefined) {
    next.termsAcceptedAt = preserveTimestampField(next.termsAcceptedAt);
  }
  if (typeof next.hourlyRateMad === 'number' && Number.isFinite(next.hourlyRateMad)) {
    next.hourlyRateMad = Math.round(next.hourlyRateMad);
  }
  return next;
}

function sanitizePrivateProfileForUpdate(
  uid: string,
  existing: Record<string, unknown> | null,
  overrides: Record<string, unknown>
): Record<string, unknown> {
  const next = pickAllowedFields(
    { ...(existing || {}), ...overrides, uid },
    ALLOWED_PRIVATE_PROFILE_KEYS
  );
  if (
    typeof next.phone === 'string' &&
    !/^\+212[5-7][0-9]{8}$/.test(next.phone)
  ) {
    delete next.phone;
  }
  if (
    typeof next.withdrawableBalanceMad === 'number' &&
    Number.isFinite(next.withdrawableBalanceMad)
  ) {
    next.withdrawableBalanceMad = Math.max(0, Math.round(next.withdrawableBalanceMad));
  }
  return next;
}

function sanitizeJsonSnapshot(
  input: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = typeof v === 'string' ? v.slice(0, 400) : v;
    } else if (Array.isArray(v)) {
      out[k] = v.slice(0, 20).map((item) =>
        typeof item === 'string' ? item.slice(0, 120) : typeof item === 'number' || typeof item === 'boolean' ? item : String(item).slice(0, 120)
      );
    }
  }
  return out;
}

function makeAuditLogId(actionType: string, targetId: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const safeAction = actionType.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  const safeTarget = targetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  return `audit_${Date.now()}_${safeAction}_${safeTarget}_${rand}`.slice(0, 120);
}

export interface AdminActorContext {
  uid: string;
  email: string;
  role: AdminRole;
}

function buildAuditDoc(params: {
  actor: AdminActorContext;
  actionType: AdminAuditActionType | string;
  targetCollection: string;
  targetId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string;
}): Record<string, unknown> {
  return {
    adminUid: params.actor.uid,
    adminEmail: (params.actor.email || 'admin@moul-lkhedma.ma').slice(0, 160),
    adminRole: params.actor.role,
    actionType: String(params.actionType).slice(0, 48),
    targetCollection: String(params.targetCollection).slice(0, 48),
    targetId: String(params.targetId).slice(0, 128),
    beforeState: sanitizeJsonSnapshot(params.beforeState),
    afterState: sanitizeJsonSnapshot(params.afterState),
    reason: (params.reason || 'Action administrative').trim().slice(0, 300),
  };
}

function normalizeWalletPayload(
  uid: string,
  existing: Record<string, unknown> | null,
  overrides: Partial<{
    balance: number;
    welcomeBonusClaimed: boolean;
    totalPurchasedMAD: number;
    proPassExpiresAt: unknown;
  }>
): Record<string, unknown> {
  const artisanRefCode =
    typeof existing?.artisanRefCode === 'string' && /^MK-[A-Z0-9]{4,8}$/.test(existing.artisanRefCode)
      ? existing.artisanRefCode
      : generateArtisanRefCode(uid);
  const proPassRaw =
    overrides.proPassExpiresAt !== undefined
      ? overrides.proPassExpiresAt
      : existing?.proPassExpiresAt ?? null;
  const out: Record<string, unknown> = {
    balance: overrides.balance ?? Number(existing?.balance ?? 0),
    artisanRefCode,
    welcomeBonusClaimed:
      overrides.welcomeBonusClaimed ?? Boolean(existing?.welcomeBonusClaimed ?? false),
    totalPurchasedMAD: overrides.totalPurchasedMAD ?? Number(existing?.totalPurchasedMAD ?? 0),
    proPassExpiresAt: proPassRaw === null ? null : preserveTimestampField(proPassRaw),
  };
  if (Array.isArray(existing?.priorityNeighborhoods)) {
    out.priorityNeighborhoods = (existing.priorityNeighborhoods as unknown[])
      .filter((x): x is string => typeof x === 'string')
      .slice(0, 2);
  }
  return out;
}

/**
 * Atomically approves a provider's CIN verification:
 * - Updates providerDocuments/{uid} (if present) -> status: 'verified'
 * - Updates providers/{uid} & users/{uid} -> verifiedBadge: true, cinStatus: 'verified'
 * - Optionally grants independent OFPPT/ISTA diploma badge (`ofpptVerified`)
 * - Atomically grants the one-time +3 Crédits Pack Découverte welcome bonus if `!welcomeBonusClaimed`
 * - Writes an immutable record to `admin_audit_logs/{logId}`
 */
export async function approveCinVerificationTransaction(
  store: WalletStoreAdapter,
  params: {
    providerUid: string;
    actor: AdminActorContext;
    ofpptVerified?: boolean;
    reason?: string;
  }
): Promise<AdminVerificationActionResult> {
  const uid = assertValidId(params.providerUid, 'providerUid');
  const reason = (params.reason || 'CIN vérifiée conforme par administration').trim().slice(0, 300);

  return store.runTransaction(async (tx) => {
    const ledgerId = `welcome_bonus_${uid}`;
    const [docSnap, providerSnap, privateProfileSnap, userSnap, walletSnap, ledgerSnap, pricingSnap] =
      await Promise.all([
        tx.get(`providerDocuments/${uid}`),
        tx.get(`providers/${uid}`),
        tx.get(`providers/${uid}/private/profile`),
        tx.get(`users/${uid}`),
        tx.get(`provider_wallets/${uid}`),
        tx.get(`wallet_ledger/${ledgerId}`),
        tx.get('system_config/pricing'),
      ]);

    if (!providerSnap.exists && !docSnap.exists) {
      throw new WalletEngineError(404, 'PROVIDER_NOT_FOUND', 'Provider dossier not found.');
    }

    const beforeState = {
      kycStatus: docSnap.data?.status ?? 'none',
      verifiedBadge: Boolean(providerSnap.data?.verifiedBadge),
      cinStatus: String(providerSnap.data?.cinStatus ?? (providerSnap.data?.verifiedBadge ? 'verified' : 'pending')),
      ofpptVerified: Boolean(providerSnap.data?.ofpptVerified),
      walletBalance: Number(walletSnap.data?.balance ?? 0),
      welcomeBonusClaimed: Boolean(walletSnap.data?.welcomeBonusClaimed),
    };

    const nextOfppt =
      params.ofpptVerified !== undefined
        ? Boolean(params.ofpptVerified)
        : Boolean(providerSnap.data?.ofpptVerified);

    if (docSnap.exists && docSnap.data) {
      const nextKyc = sanitizeKycForUpdate(docSnap.data, {
        status: 'verified',
        reviewedByUid: params.actor.uid,
        rejectionReason: undefined,
      });
      tx.update(`providerDocuments/${uid}`, nextKyc, ['reviewedAt', 'updatedAt']);
    }

    if (providerSnap.exists && providerSnap.data) {
      const nextProv = sanitizeProviderForUpdate(providerSnap.data, {
        verifiedBadge: true,
        cinStatus: 'verified',
        ofpptVerified: nextOfppt,
      });
      const tsFields = nextProv.createdAt ? ['updatedAt'] : ['createdAt', 'updatedAt'];
      tx.update(`providers/${uid}`, nextProv, tsFields);
    }

    if (privateProfileSnap.exists && privateProfileSnap.data) {
      const nextPrivate = sanitizePrivateProfileForUpdate(uid, privateProfileSnap.data, {
        cinRejectionReason: undefined,
        cinRejectionNote: undefined,
      });
      tx.update(`providers/${uid}/private/profile`, nextPrivate, ['updatedAt']);
    }

    if (userSnap.exists && userSnap.data) {
      const nextUser = sanitizeUserForUpdate(userSnap.data, {
        verifiedBadge: true,
      });
      const tsFields = nextUser.createdAt ? ['updatedAt'] : ['createdAt', 'updatedAt'];
      tx.update(`users/${uid}`, nextUser, tsFields);
    }

    const currentBalance = Number(walletSnap.data?.balance ?? 0);
    const welcomeBonusCredits = resolveWelcomeBonusCredits(
      pricingSnap.exists ? (pricingSnap.data as DynamicPricingConfigInput) : null
    );
    const shouldGrantWelcome =
      welcomeBonusCredits > 0 &&
      walletSnap.data?.welcomeBonusClaimed !== true &&
      !ledgerSnap.exists;
    const nextBalance = shouldGrantWelcome
      ? currentBalance + welcomeBonusCredits
      : currentBalance;

    if (shouldGrantWelcome) {
      const walletPayload = normalizeWalletPayload(uid, walletSnap.data, {
        balance: nextBalance,
        welcomeBonusClaimed: true,
      });
      if (walletSnap.exists) {
        tx.update(`provider_wallets/${uid}`, walletPayload, ['updatedAt']);
      } else {
        tx.create(`provider_wallets/${uid}`, walletPayload, ['updatedAt']);
      }

      tx.create(
        `wallet_ledger/${ledgerId}`,
        {
          uid,
          type: 'welcome_bonus' satisfies WalletLedgerType,
          amount: welcomeBonusCredits,
          referenceId: uid,
          idempotencyKey: ledgerId,
          note: `Pack Découverte — Bonus de bienvenue CIN vérifiée (+${welcomeBonusCredits} crédits)`,
        },
        ['createdAt']
      );
    }

    const auditId = makeAuditLogId('cin_approved', uid);
    tx.create(
      `admin_audit_logs/${auditId}`,
      buildAuditDoc({
        actor: params.actor,
        actionType: 'cin_approved',
        targetCollection: 'providers',
        targetId: uid,
        beforeState,
        afterState: {
          kycStatus: 'verified',
          verifiedBadge: true,
          cinStatus: 'verified',
          ofpptVerified: nextOfppt,
          walletBalance: nextBalance,
          welcomeBonusGranted: shouldGrantWelcome,
        },
        reason,
      }),
      ['createdAt']
    );

    return {
      uid,
      cinStatus: 'verified',
      ofpptVerified: nextOfppt,
      welcomeBonusGranted: shouldGrantWelcome,
      creditsGranted: shouldGrantWelcome ? welcomeBonusCredits : 0,
      newBalance: nextBalance,
    };
  });
}

/**
 * Atomically rejects a provider's CIN verification with structured reason & optional custom note,
 * and logs the full before/after transition to `admin_audit_logs`.
 */
export async function rejectCinVerificationTransaction(
  store: WalletStoreAdapter,
  params: {
    providerUid: string;
    actor: AdminActorContext;
    rejectionReason: CinRejectionReasonCode | string;
    rejectionNote?: string;
  }
): Promise<AdminVerificationActionResult> {
  const uid = assertValidId(params.providerUid, 'providerUid');
  const rejectionReason = (params.rejectionReason || '').trim().slice(0, 120);
  if (!rejectionReason) {
    throw new WalletEngineError(400, 'REASON_REQUIRED', 'A structured rejection reason is required.');
  }
  const rejectionNote = (params.rejectionNote || '').trim().slice(0, 260);
  const combinedReason = rejectionNote ? `${rejectionReason} — ${rejectionNote}` : rejectionReason;

  return store.runTransaction(async (tx) => {
    const [docSnap, providerSnap, privateProfileSnap, userSnap] = await Promise.all([
      tx.get(`providerDocuments/${uid}`),
      tx.get(`providers/${uid}`),
      tx.get(`providers/${uid}/private/profile`),
      tx.get(`users/${uid}`),
    ]);

    if (!providerSnap.exists && !docSnap.exists) {
      throw new WalletEngineError(404, 'PROVIDER_NOT_FOUND', 'Provider dossier not found.');
    }

    const beforeState = {
      kycStatus: docSnap.data?.status ?? 'none',
      verifiedBadge: Boolean(providerSnap.data?.verifiedBadge),
      cinStatus: String(providerSnap.data?.cinStatus ?? 'pending'),
    };

    if (docSnap.exists && docSnap.data) {
      const nextKyc = sanitizeKycForUpdate(docSnap.data, {
        status: 'rejected',
        rejectionReason: combinedReason.slice(0, 390),
        reviewedByUid: params.actor.uid,
      });
      tx.update(`providerDocuments/${uid}`, nextKyc, ['reviewedAt', 'updatedAt']);
    }

    if (providerSnap.exists && providerSnap.data) {
      const nextProv = sanitizeProviderForUpdate(providerSnap.data, {
        verifiedBadge: false,
        cinStatus: 'rejected',
      });
      const tsFields = nextProv.createdAt ? ['updatedAt'] : ['createdAt', 'updatedAt'];
      tx.update(`providers/${uid}`, nextProv, tsFields);
    }

    const nextPrivate = sanitizePrivateProfileForUpdate(
      uid,
      privateProfileSnap.exists ? privateProfileSnap.data : null,
      {
        cinRejectionReason: rejectionReason,
        cinRejectionNote: rejectionNote || undefined,
      }
    );
    if (privateProfileSnap.exists) {
      tx.update(`providers/${uid}/private/profile`, nextPrivate, ['updatedAt']);
    } else {
      tx.create(`providers/${uid}/private/profile`, nextPrivate, ['updatedAt']);
    }

    if (userSnap.exists && userSnap.data) {
      const nextUser = sanitizeUserForUpdate(userSnap.data, {
        verifiedBadge: false,
      });
      const tsFields = nextUser.createdAt ? ['updatedAt'] : ['createdAt', 'updatedAt'];
      tx.update(`users/${uid}`, nextUser, tsFields);
    }

    const auditId = makeAuditLogId('cin_rejected', uid);
    tx.create(
      `admin_audit_logs/${auditId}`,
      buildAuditDoc({
        actor: params.actor,
        actionType: 'cin_rejected',
        targetCollection: 'providers',
        targetId: uid,
        beforeState,
        afterState: {
          kycStatus: 'rejected',
          verifiedBadge: false,
          cinStatus: 'rejected',
          rejectionReason,
          rejectionNote,
        },
        reason: combinedReason,
      }),
      ['createdAt']
    );

    return {
      uid,
      cinStatus: 'rejected',
      rejectionReason,
      rejectionNote,
    };
  });
}

/**
 * Atomic manual wallet credit adjustment (positive promotional grant or negative correction).
 * Requires a mandatory reason and writes both `wallet_ledger` (`admin_adjustment`) and `admin_audit_logs`.
 */
export async function adjustProviderWalletTransaction(
  store: WalletStoreAdapter,
  params: {
    providerUid: string;
    delta: number;
    reason: string;
    actor: AdminActorContext;
    idempotencyKey?: string;
  }
): Promise<AdminWalletAdjustResult> {
  const uid = assertValidId(params.providerUid, 'providerUid');
  const delta = Math.round(Number(params.delta));
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1000) {
    throw new WalletEngineError(
      400,
      'INVALID_DELTA',
      'Credit adjustment must be a non-zero integer between -1000 and +1000.'
    );
  }
  const reason = (params.reason || '').trim().slice(0, 260);
  if (reason.length < 4) {
    throw new WalletEngineError(
      400,
      'REASON_REQUIRED',
      'A clear audit reason (min 4 characters) is mandatory for manual wallet adjustments.'
    );
  }

  const ledgerId = assertValidId(
    params.idempotencyKey || `adj_${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'idempotencyKey'
  );

  return store.runTransaction(async (tx) => {
    const [walletSnap, existingLedger] = await Promise.all([
      tx.get(`provider_wallets/${uid}`),
      tx.get(`wallet_ledger/${ledgerId}`),
    ]);

    if (existingLedger.exists) {
      throw new WalletEngineError(
        409,
        'ADJUSTMENT_ALREADY_APPLIED',
        'This manual wallet adjustment has already been processed.'
      );
    }

    const previousBalance = Number(walletSnap.data?.balance ?? 0);
    const nextBalance = previousBalance + delta;
    if (nextBalance < 0) {
      throw new WalletEngineError(
        400,
        'NEGATIVE_BALANCE',
        `Cannot deduct ${Math.abs(delta)} credits from a wallet with balance ${previousBalance}.`
      );
    }

    const walletPayload = normalizeWalletPayload(uid, walletSnap.data, {
      balance: nextBalance,
    });
    const artisanRefCode = String(walletPayload.artisanRefCode);

    if (walletSnap.exists) {
      tx.update(`provider_wallets/${uid}`, walletPayload, ['updatedAt']);
    } else {
      tx.create(`provider_wallets/${uid}`, walletPayload, ['updatedAt']);
    }

    tx.create(
      `wallet_ledger/${ledgerId}`,
      {
        uid,
        type: 'admin_adjustment' satisfies WalletLedgerType,
        amount: delta,
        referenceId: params.actor.uid,
        idempotencyKey: ledgerId,
        note: `Ajustement admin (${delta > 0 ? `+${delta}` : delta} cr) — ${reason}`.slice(0, 300),
      },
      ['createdAt']
    );

    const auditId = makeAuditLogId('wallet_adjusted', uid);
    tx.create(
      `admin_audit_logs/${auditId}`,
      buildAuditDoc({
        actor: params.actor,
        actionType: 'wallet_adjusted',
        targetCollection: 'provider_wallets',
        targetId: uid,
        beforeState: { balance: previousBalance, artisanRefCode },
        afterState: { balance: nextBalance, artisanRefCode, delta, ledgerId },
        reason,
      }),
      ['createdAt']
    );

    return {
      uid,
      artisanRefCode,
      delta,
      previousBalance,
      newBalance: nextBalance,
      ledgerId,
    };
  });
}

/**
 * Atomic user & Maâlem status update:
 * - Suspend / Reactivate user account (`users/{uid}.accountStatus`)
 * - Toggle independent OFPPT/ISTA Diploma verified badge (`providers/{uid}.ofpptVerified`)
 * - Enable / Disable Maâlem Pro Pass (`provider_wallets/{uid}.proPassExpiresAt` + optional bonus credits)
 * - Logs immutable before/after diff to `admin_audit_logs`.
 */
export async function updateUserAdminStatusTransaction(
  store: WalletStoreAdapter,
  params: {
    targetUid: string;
    patch: AdminUserStatusPatchPayload;
    actor: AdminActorContext;
    nowMs?: number;
  }
): Promise<AdminUserStatusPatchResult> {
  const uid = assertValidId(params.targetUid, 'targetUid');
  const reason = (params.patch.reason || '').trim().slice(0, 260);
  if (reason.length < 3) {
    throw new WalletEngineError(400, 'REASON_REQUIRED', 'An audit reason is required.');
  }
  const nowMs = params.nowMs ?? Date.now();

  return store.runTransaction(async (tx) => {
    const [userSnap, providerSnap, walletSnap] = await Promise.all([
      tx.get(`users/${uid}`),
      tx.get(`providers/${uid}`),
      tx.get(`provider_wallets/${uid}`),
    ]);

    if (!userSnap.exists && !providerSnap.exists) {
      throw new WalletEngineError(404, 'USER_NOT_FOUND', 'User or provider record not found.');
    }

    const beforeState: Record<string, unknown> = {
      accountStatus: String(userSnap.data?.accountStatus ?? 'active'),
      ofpptVerified: Boolean(providerSnap.data?.ofpptVerified),
      proPassExpiresAt: walletSnap.data?.proPassExpiresAt ?? null,
      walletBalance: Number(walletSnap.data?.balance ?? 0),
    };

    const result: AdminUserStatusPatchResult = { uid };
    const afterState: Record<string, unknown> = { ...beforeState };
    let actionType: AdminAuditActionType = 'user_status_updated';

    if (params.patch.accountStatus && userSnap.exists && userSnap.data) {
      const nextStatus = params.patch.accountStatus;
      const nextUser = sanitizeUserForUpdate(userSnap.data, {
        accountStatus: nextStatus,
        suspensionReason:
          nextStatus === 'suspended' && params.patch.suspensionReason
            ? params.patch.suspensionReason.trim().slice(0, 240)
            : undefined,
      });
      const tsFields = nextUser.createdAt ? ['updatedAt'] : ['createdAt', 'updatedAt'];
      tx.update(`users/${uid}`, nextUser, tsFields);
      result.accountStatus = nextStatus;
      afterState.accountStatus = nextStatus;
    }

    if (params.patch.ofpptVerified !== undefined && providerSnap.exists && providerSnap.data) {
      const nextOfppt = Boolean(params.patch.ofpptVerified);
      const nextProv = sanitizeProviderForUpdate(providerSnap.data, {
        ofpptVerified: nextOfppt,
      });
      const tsFields = nextProv.createdAt ? ['updatedAt'] : ['createdAt', 'updatedAt'];
      tx.update(`providers/${uid}`, nextProv, tsFields);
      result.ofpptVerified = nextOfppt;
      afterState.ofpptVerified = nextOfppt;
      actionType = 'ofppt_badge_updated';
    }

    if (params.patch.proPassEnabled !== undefined) {
      actionType = 'pro_pass_updated';
      const days = Math.max(1, Math.min(365, Math.round(Number(params.patch.proPassDays || 30))));
      const nextExpiresIso = params.patch.proPassEnabled
        ? new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString()
        : null;
      const bonusCredits = params.patch.proPassEnabled
        ? Math.max(0, Math.min(100, Math.round(Number(params.patch.proPassBonusCredits || 0))))
        : 0;
      const nextBalance = Number(walletSnap.data?.balance ?? 0) + bonusCredits;

      const walletPayload = normalizeWalletPayload(uid, walletSnap.data, {
        balance: nextBalance,
        proPassExpiresAt: nextExpiresIso,
      });

      if (walletSnap.exists) {
        tx.update(`provider_wallets/${uid}`, walletPayload, ['updatedAt']);
      } else {
        tx.create(`provider_wallets/${uid}`, walletPayload, ['updatedAt']);
      }

      if (bonusCredits > 0) {
        const ledgerId = `propass_${uid}_${nowMs}`;
        tx.create(
          `wallet_ledger/${ledgerId}`,
          {
            uid,
            type: 'admin_adjustment' satisfies WalletLedgerType,
            amount: bonusCredits,
            referenceId: uid,
            idempotencyKey: ledgerId,
            note: `Activation Maâlem Pro Pass (+${bonusCredits} cr · ${days}j)`,
          },
          ['createdAt']
        );
      }

      result.proPassExpiresAtIso = nextExpiresIso;
      result.newBalance = nextBalance;
      afterState.proPassExpiresAt = nextExpiresIso;
      afterState.walletBalance = nextBalance;
    }

    const auditId = makeAuditLogId(actionType, uid);
    tx.create(
      `admin_audit_logs/${auditId}`,
      buildAuditDoc({
        actor: params.actor,
        actionType,
        targetCollection: params.patch.proPassEnabled !== undefined ? 'provider_wallets' : 'users',
        targetId: uid,
        beforeState,
        afterState,
        reason,
      }),
      ['createdAt']
    );

    return result;
  });
}

/**
 * Super-Admin-only atomic platform configuration update persisted to `system_config/{section}`
 * with immutable audit log entry.
 */
export async function updateSystemConfigSectionTransaction(
  store: WalletStoreAdapter,
  params: {
    section: SystemConfigSectionId;
    payload: Record<string, unknown>;
    actor: AdminActorContext;
    reason?: string;
  }
): Promise<{ section: SystemConfigSectionId; updatedByEmail: string }> {
  const allowed: readonly SystemConfigSectionId[] = [
    'pricing',
    'topup_instructions',
    'catalog',
    'feature_flags',
  ];
  if (!allowed.includes(params.section)) {
    throw new WalletEngineError(400, 'INVALID_CONFIG_SECTION', 'Unsupported config section.');
  }

  return store.runTransaction(async (tx) => {
    const existingSnap = await tx.get(`system_config/${params.section}`);
    const nextDoc: Record<string, unknown> = {
      ...params.payload,
      section: params.section,
      updatedByUid: params.actor.uid,
      updatedByEmail: params.actor.email,
    };
    delete nextDoc.updatedAt;

    tx.set(`system_config/${params.section}`, nextDoc, ['updatedAt']);

    const auditId = makeAuditLogId('config_updated', params.section);
    tx.create(
      `admin_audit_logs/${auditId}`,
      buildAuditDoc({
        actor: params.actor,
        actionType: 'config_updated',
        targetCollection: 'system_config',
        targetId: params.section,
        beforeState: existingSnap.data ? { section: params.section, updatedByEmail: existingSnap.data.updatedByEmail ?? null } : null,
        afterState: { section: params.section, updatedByEmail: params.actor.email },
        reason: params.reason || `Mise à jour de la section ${params.section}`,
      }),
      ['createdAt']
    );

    return { section: params.section, updatedByEmail: params.actor.email };
  });
}

/**
 * Single-transaction wrapper around approveTopupTransaction that atomically appends
 * an immutable `admin_audit_logs` record inside the exact same Firestore transaction.
 */
export async function approveTopupWithAudit(
  store: WalletStoreAdapter,
  params: { reqId: string; actor: AdminActorContext; reason?: string }
): Promise<TopupDecisionResult> {
  return approveTopupTransaction(store, {
    reqId: params.reqId,
    adminUid: params.actor.uid,
    auditHook: ({ req, result }) => {
      const auditId = makeAuditLogId('topup_approved', params.reqId);
      return {
        docPath: `admin_audit_logs/${auditId}`,
        data: buildAuditDoc({
          actor: params.actor,
          actionType: 'topup_approved',
          targetCollection: 'topup_requests',
          targetId: params.reqId,
          beforeState: {
            status: req.status ?? 'pending',
            amountMAD: req.amountMAD ?? 0,
            creditsToGrant: req.creditsToGrant ?? 0,
          },
          afterState: {
            status: 'approved',
            creditsGranted: result.creditsGranted,
            newBalance: result.newBalance ?? 0,
          },
          reason: params.reason || `Recharge validée (+${result.creditsGranted} crédits)`,
        }),
      };
    },
  });
}

/**
 * Single-transaction wrapper around rejectTopupTransaction that atomically appends
 * an immutable `admin_audit_logs` record inside the exact same Firestore transaction.
 */
export async function rejectTopupWithAudit(
  store: WalletStoreAdapter,
  params: { reqId: string; actor: AdminActorContext; reason?: string }
): Promise<TopupDecisionResult> {
  return rejectTopupTransaction(store, {
    reqId: params.reqId,
    adminUid: params.actor.uid,
    reason: params.reason,
    auditHook: ({ req }) => {
      const auditId = makeAuditLogId('topup_rejected', params.reqId);
      return {
        docPath: `admin_audit_logs/${auditId}`,
        data: buildAuditDoc({
          actor: params.actor,
          actionType: 'topup_rejected',
          targetCollection: 'topup_requests',
          targetId: params.reqId,
          beforeState: {
            status: req.status ?? 'pending',
            amountMAD: req.amountMAD ?? 0,
          },
          afterState: {
            status: 'rejected',
            rejectionReason: params.reason || 'Reçu non conforme',
          },
          reason: params.reason || 'Demande de recharge rejetée',
        }),
      };
    },
  });
}

/**
 * Single-transaction wrapper around refundLeadTransaction that atomically appends
 * an immutable `admin_audit_logs` record inside the exact same Firestore transaction.
 */
export async function refundLeadWithAudit(
  store: WalletStoreAdapter,
  params: {
    leadId: string;
    actor: AdminActorContext;
    reason?: string;
    targetProviderUids?: string[];
  }
): Promise<LeadRefundResult> {
  return refundLeadTransaction(store, {
    leadId: params.leadId,
    adminUid: params.actor.uid,
    reason: params.reason,
    targetProviderUids: params.targetProviderUids,
    auditHook: ({ lead, result }) => {
      const auditId = makeAuditLogId('lead_refunded', params.leadId);
      return {
        docPath: `admin_audit_logs/${auditId}`,
        data: buildAuditDoc({
          actor: params.actor,
          actionType: 'lead_refunded',
          targetCollection: 'leads',
          targetId: params.leadId,
          beforeState: {
            status: lead.status ?? 'open',
            unlockedCount: Number(lead.unlockedCount ?? 0),
          },
          afterState: {
            status: result.leadStatus,
            refundedProviderUids: result.refundedProviderUids,
            totalCreditsRefunded: result.totalCreditsRefunded,
          },
          reason: params.reason || 'Clôture & remboursement Maâlems (numéro injoignable / annulé)',
        }),
      };
    },
  });
}

/**
 * Server-side Executive Overview metrics aggregator (`GET /api/admin/metrics/overview`).
 * Uses Firestore `:runAggregationQuery` (`count()` / `sum()`) for exact totals and targeted
 * ordered `:runQuery` calls instead of 6 unindexed full-collection `listDocuments` scans.
 */
export async function fetchServerOverviewMetrics(
  restClient: FirestoreRestClient,
  range: AdminTimeRange
): Promise<AdminOverviewMetricsResponse> {
  const nowIso = new Date().toISOString();

  const safeAggregate = async (
    collectionId: string,
    aggregations: Parameters<FirestoreRestClient['runAggregationQuery']>[1],
    filters: Parameters<FirestoreRestClient['runAggregationQuery']>[2] = []
  ): Promise<Record<string, number> | null> => {
    try {
      return await restClient.runAggregationQuery(collectionId, aggregations, filters);
    } catch {
      return null;
    }
  };

  const [
    verifiedProvidersAgg,
    availableProvidersAgg,
    activeProPassAgg,
    approvedTopupsAgg,
    pendingTopupsAgg,
    pendingKycAgg,
    leadsTotalAgg,
    pendingTopupDocs,
    approvedTopupDocs,
    ledgerDocs,
    leadDocs,
    providerDocs,
    pendingKycDocs,
    pricingDoc,
  ] = await Promise.all([
    safeAggregate(
      'providers',
      [{ alias: 'verifiedCount', type: 'count' }],
      [{ field: 'verifiedBadge', value: true }]
    ),
    safeAggregate(
      'providers',
      [{ alias: 'availableCount', type: 'count' }],
      [
        { field: 'verifiedBadge', value: true },
        { field: 'isAvailableNow', value: true },
      ]
    ),
    safeAggregate(
      'provider_wallets',
      [{ alias: 'proPassActiveCount', type: 'count' }],
      [{ field: 'proPassExpiresAt', op: 'GREATER_THAN', value: asFirestoreTimestamp(nowIso) }]
    ),
    safeAggregate(
      'topup_requests',
      [
        { alias: 'approvedCount', type: 'count' },
        { alias: 'approvedSumMad', type: 'sum', field: 'amountMAD' },
      ],
      [{ field: 'status', value: 'approved' }]
    ),
    safeAggregate(
      'topup_requests',
      [{ alias: 'pendingCount', type: 'count' }],
      [{ field: 'status', value: 'pending' }]
    ),
    safeAggregate(
      'providerDocuments',
      [{ alias: 'pendingCinCount', type: 'count' }],
      [{ field: 'status', op: 'IN', value: ['submitted', 'under_review'] }]
    ),
    safeAggregate('leads', [{ alias: 'totalLeads', type: 'count' }]),
    restClient.runQuery(
      'topup_requests',
      [{ field: 'status', value: 'pending' }],
      100,
      [{ field: 'createdAt', direction: 'DESCENDING' }]
    ),
    range === 'all'
      ? Promise.resolve<Array<{ id: string; data: Record<string, unknown> }>>([])
      : restClient.runQuery(
          'topup_requests',
          [{ field: 'status', value: 'approved' }],
          200,
          [{ field: 'createdAt', direction: 'DESCENDING' }]
        ),
    restClient.runQuery('wallet_ledger', [], 200, [
      { field: 'createdAt', direction: 'DESCENDING' },
    ]),
    restClient.runQuery('leads', [], 200, [{ field: 'createdAt', direction: 'DESCENDING' }]),
    restClient.runQuery('providers', [{ field: 'verifiedBadge', value: true }], 200),
    restClient.runQuery(
      'providerDocuments',
      [{ field: 'status', op: 'IN', value: ['submitted', 'under_review'] }],
      100
    ),
    restClient.getDocument('system_config/pricing').catch(() => ({ exists: false, data: null })),
  ]);

  const mapTopup = ({ id, data }: { id: string; data: Record<string, unknown> }): TopupRequest => ({
    id,
    uid: String(data.uid || ''),
    artisanRefCode: String(data.artisanRefCode || ''),
    providerName: typeof data.providerName === 'string' ? data.providerName : undefined,
    packId: (data.packId as TopupRequest['packId']) || 'depart',
    amountMAD: Number(data.amountMAD ?? 0),
    creditsToGrant: Number(data.creditsToGrant ?? 0),
    method: (data.method as TopupRequest['method']) || 'virement',
    receiptUrl: typeof data.receiptUrl === 'string' ? data.receiptUrl : null,
    status: (data.status as TopupRequest['status']) || 'pending',
    createdAtIso: String(data.createdAt || ''),
    reviewedAtIso: data.reviewedAt ? String(data.reviewedAt) : null,
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : null,
  });

  const topups: TopupRequest[] = [
    ...pendingTopupDocs.map(mapTopup),
    ...approvedTopupDocs.map(mapTopup),
  ];

  const ledger: WalletLedgerEntry[] = ledgerDocs.map(({ id, data }) => ({
    id,
    uid: String(data.uid || ''),
    type: (data.type as WalletLedgerType) || 'lead_unlock',
    amount: Number(data.amount ?? 0),
    referenceId: String(data.referenceId || ''),
    idempotencyKey: String(data.idempotencyKey || id),
    note: String(data.note || ''),
    createdAtIso: String(data.createdAt || ''),
  }));

  const leads: LeadRecord[] = leadDocs.map(({ id, data }) => {
    const unlockedBy = Array.isArray(data.unlockedBy)
      ? data.unlockedBy.filter((x): x is string => typeof x === 'string')
      : [];
    return {
      id,
      clientId: String(data.clientId || ''),
      jobRef: String(data.jobRef || id.slice(0, 8)),
      title: String(data.title || ''),
      trade: (data.trade as ServiceCategory) || 'Plomberie',
      city: (data.city as MoroccanCity) || 'Casablanca',
      neighborhood: String(data.neighborhood || ''),
      description: String(data.description || ''),
      photos: [],
      budgetMad: Number(data.budgetMad ?? 0),
      urgency: (data.urgency as JobUrgency) || 'this_week',
      preferredDate: String(data.preferredDate || ''),
      preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
      creditCost: Number(data.creditCost ?? 1),
      unlockedCount: Number(data.unlockedCount ?? unlockedBy.length),
      maxUnlocks: Number(data.maxUnlocks ?? 3),
      unlockedBy,
      unreachableFlags: Array.isArray(data.unreachableFlags)
        ? data.unreachableFlags.filter((x): x is string => typeof x === 'string')
        : [],
      refundedUids: Array.isArray(data.refundedUids)
        ? data.refundedUids.filter((x): x is string => typeof x === 'string')
        : [],
      status: (data.status as LeadRecord['status']) || 'open',
      clientPhoneVerified: Boolean(data.clientPhoneVerified),
      createdAtIso: String(data.createdAt || ''),
      updatedAtIso: String(data.updatedAt || ''),
    };
  });

  const providers: VettedProvider[] = providerDocs.map(({ id, data }) => {
    const loc = (data.location && typeof data.location === 'object'
      ? data.location
      : {}) as Record<string, unknown>;
    return {
      uid: id,
      id,
      fullNameFr: String(data.fullNameFr || ''),
      fullNameAr: String(data.fullNameAr || ''),
      category: (data.category as ServiceCategory) || 'Plomberie',
      bioFr: String(data.bioFr || ''),
      bioAr: String(data.bioAr || ''),
      hourlyRateMAD: Number(data.hourlyRateMAD ?? 120),
      fixedVisitFeeMAD: Number(data.fixedVisitFeeMAD ?? 50),
      experienceYears: Number(data.experienceYears ?? 1),
      skills: [],
      skillsAr: [],
      portfolioImages: [],
      ratingAvg: Number(data.ratingAvg ?? 5),
      reviewCount: Number(data.reviewCount ?? 0),
      isAvailableNow: Boolean(data.isAvailableNow),
      verifiedBadge: Boolean(data.verifiedBadge),
      cinVerified: Boolean(data.verifiedBadge),
      cinNumberMasked: '',
      completedJobs: Number(data.completedJobs ?? 0),
      responseMinutes: Number(data.responseMinutes ?? 30),
      diplomaFr: String(data.diplomaFr || ''),
      diplomaAr: String(data.diplomaAr || ''),
      phone: '',
      phoneMasked: typeof data.phoneMasked === 'string' ? data.phoneMasked : '',
      location: {
        lat: Number(loc.lat ?? 33.57),
        lng: Number(loc.lng ?? -7.58),
        city: (loc.city as MoroccanCity) || 'Casablanca',
        quartier: String(loc.quartier || 'Centre'),
        quartierAr: String(loc.quartier || ''),
      },
      reviews: [],
    };
  });

  const kycRecords: ProviderKycDocumentRecord[] = pendingKycDocs.map(({ id, data }) => ({
    uid: id,
    cinNumberMasked: String(data.cinNumberMasked || ''),
    cinFrontUrl: String(data.cinFrontUrl || ''),
    cinBackUrl: String(data.cinBackUrl || ''),
    status: (data.status as ProviderKycDocumentRecord['status']) || 'submitted',
    submittedAtIso: String(data.submittedAt || ''),
  }));

  const baseKpis = computeAdminOverviewKpis({
    topups,
    ledger,
    leads,
    providers,
    wallets: [] as ProviderWallet[],
    range,
  });

  const proPassActiveCount = activeProPassAgg?.proPassActiveCount ?? baseKpis.proPassActiveCount;
  const rawProPassPrice = pricingDoc.exists
    ? Number((pricingDoc.data as DynamicPricingConfigInput | null)?.proPassMonthlyPriceMad)
    : NaN;
  const proPassMonthlyPriceMad =
    Number.isFinite(rawProPassPrice) && rawProPassPrice > 0
      ? Math.round(rawProPassPrice)
      : PRO_PASS_CONFIG.priceMad;
  const proPassRevenueMad = proPassActiveCount * proPassMonthlyPriceMad;
  const approvedTopupsCount =
    range === 'all' && approvedTopupsAgg
      ? approvedTopupsAgg.approvedCount
      : baseKpis.approvedTopupsCount;
  const topupRevenueMad =
    range === 'all' && approvedTopupsAgg
      ? approvedTopupsAgg.approvedSumMad
      : baseKpis.revenueCollectedMad;

  const kpis = {
    ...baseKpis,
    proPassActiveCount,
    approvedTopupsCount,
    revenueCollectedMad: topupRevenueMad + proPassRevenueMad,
    verifiedProvidersCount: verifiedProvidersAgg?.verifiedCount ?? baseKpis.verifiedProvidersCount,
    availableNowProvidersCount:
      availableProvidersAgg?.availableCount ?? baseKpis.availableNowProvidersCount,
    leadsPublished:
      range === 'all' && leadsTotalAgg ? leadsTotalAgg.totalLeads : baseKpis.leadsPublished,
  };

  const baseSla = computeAdminSlaAlerts({ topups, kycDocs: kycRecords, leads });
  const sla = {
    ...baseSla,
    pendingTopupsTotal: pendingTopupsAgg?.pendingCount ?? baseSla.pendingTopupsTotal,
    pendingCinTotal: pendingKycAgg?.pendingCinCount ?? baseSla.pendingCinTotal,
  };

  return {
    range,
    kpis,
    sla,
    trend14d: build14DayLeadsVsUnlocksTrend({ leads, ledger }),
    supplyDemand: buildCityTradeSupplyDemand({ leads, providers }),
    generatedAtIso: nowIso,
  };
}
