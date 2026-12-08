import {
  MAX_LEAD_UNLOCKS,
  UNREACHABLE_REFUND_THRESHOLD,
  generateArtisanRefCode,
  getCreditPackById,
  isUnreachableFlagWindowOpen,
  resolveWelcomeBonusCredits,
  type DynamicPricingConfigInput,
} from '../config/pricing.ts';
import type {
  LeadPrivateContact,
  LeadRefundResult,
  LeadStatus,
  LeadUnlockResult,
  TopupDecisionResult,
  TopupMethod,
  TopupPackId,
  TopupRequest,
  WalletLedgerType,
  WelcomeBonusResult,
} from '../types/wallet.ts';
import {
  FirestoreRestError,
  asFirestoreTimestamp,
  type FirestoreRestClient,
  type FirestoreRestWriteOp,
} from './firestoreRestClient.ts';

export class WalletEngineError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'WalletEngineError';
    this.status = status;
    this.code = code;
  }
}

export interface WalletTxSnapshot {
  exists: boolean;
  data: Record<string, unknown> | null;
}

export interface WalletTxContext {
  get(docPath: string): Promise<WalletTxSnapshot>;
  create(docPath: string, data: Record<string, unknown>, serverTimestampFields?: string[]): void;
  update(docPath: string, data: Record<string, unknown>, serverTimestampFields?: string[]): void;
  set(docPath: string, data: Record<string, unknown>, serverTimestampFields?: string[]): void;
}

export interface WalletStoreAdapter {
  getDocument(docPath: string): Promise<WalletTxSnapshot>;
  runTransaction<T>(fn: (tx: WalletTxContext) => Promise<T>): Promise<T>;
}

/**
 * Production Firestore REST transactional adapter (works live with Firebase Auth user tokens
 * and zero IAM requirements, enforcing every rule in firestore.rules atomically).
 *
 * Google Cloud Firestore's `:beginTransaction` REST RPC rejects Firebase Auth ID tokens with
 * 403 PERMISSION_DENIED because it requires Cloud IAM rather than Security Rules. Instead, we
 * perform rule-evaluated reads (recording each document's `updateTime`) followed by an atomic
 * `:commit` batch with `currentDocument.updateTime` / `exists: false` optimistic-concurrency
 * preconditions and automatic bounded retry on concurrent modification.
 */
export class FirestoreRestWalletStore implements WalletStoreAdapter {
  private readonly client: FirestoreRestClient;

  constructor(client: FirestoreRestClient) {
    this.client = client;
  }

  async getDocument(docPath: string): Promise<WalletTxSnapshot> {
    const doc = await this.client.getDocument(docPath);
    return { exists: doc.exists, data: doc.data };
  }

  async runTransaction<T>(fn: (tx: WalletTxContext) => Promise<T>): Promise<T> {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const readUpdateTimes = new Map<string, string>();
      const pendingWrites: FirestoreRestWriteOp[] = [];

      const ctx: WalletTxContext = {
        get: async (docPath) => {
          const cleanPath = docPath.replace(/^\/+/, '');
          const doc = await this.client.getDocument(cleanPath);
          if (doc.exists && doc.updateTime) {
            readUpdateTimes.set(cleanPath, doc.updateTime);
          }
          return { exists: doc.exists, data: doc.data };
        },
        create: (docPath, data, serverTimestampFields = []) => {
          pendingWrites.push({
            docPath: docPath.replace(/^\/+/, ''),
            data,
            serverTimestampFields,
            mustExist: false,
          });
        },
        update: (docPath, data, serverTimestampFields = []) => {
          const cleanPath = docPath.replace(/^\/+/, '');
          const expectedUpdateTime = readUpdateTimes.get(cleanPath);
          pendingWrites.push({
            docPath: cleanPath,
            data,
            serverTimestampFields,
            mustExist: true,
            ...(expectedUpdateTime ? { expectedUpdateTime } : {}),
          });
        },
        set: (docPath, data, serverTimestampFields = []) => {
          pendingWrites.push({
            docPath: docPath.replace(/^\/+/, ''),
            data,
            serverTimestampFields,
          });
        },
      };

      const result = await fn(ctx);
      if (pendingWrites.length === 0) {
        return result;
      }

      try {
        await this.client.commitTransaction(undefined, pendingWrites);
        return result;
      } catch (err) {
        const isConcurrencyConflict =
          err instanceof FirestoreRestError &&
          (err.status === 409 ||
            (err.status === 400 &&
              (err.body.includes('FAILED_PRECONDITION') ||
                err.body.includes('ALREADY_EXISTS') ||
                err.body.includes('ABORTED'))));
        if (isConcurrencyConflict && attempt < maxAttempts) {
          continue;
        }
        throw err;
      }
    }

    throw new WalletEngineError(
      409,
      'TRANSACTION_CONFLICT',
      'Concurrent modification detected. Please try again.'
    );
  }
}

/**
 * Deterministic in-memory transactional store for fast unit tests & concurrency verification.
 */
export class InMemoryWalletStore implements WalletStoreAdapter {
  readonly docs = new Map<string, Record<string, unknown>>();
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(initialDocs?: Record<string, Record<string, unknown>>) {
    if (initialDocs) {
      for (const [k, v] of Object.entries(initialDocs)) {
        this.docs.set(k.replace(/^\/+/, ''), structuredClone(v));
      }
    }
  }

  async getDocument(docPath: string): Promise<WalletTxSnapshot> {
    const key = docPath.replace(/^\/+/, '');
    const found = this.docs.get(key);
    return found ? { exists: true, data: structuredClone(found) } : { exists: false, data: null };
  }

  async runTransaction<T>(fn: (tx: WalletTxContext) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const staged: Array<{
        docPath: string;
        data: Record<string, unknown>;
        serverTimestampFields: string[];
        mustExist?: boolean;
      }> = [];

      const ctx: WalletTxContext = {
        get: async (docPath) => this.getDocument(docPath),
        create: (docPath, data, serverTimestampFields = []) => {
          staged.push({
            docPath: docPath.replace(/^\/+/, ''),
            data: structuredClone(data),
            serverTimestampFields,
            mustExist: false,
          });
        },
        update: (docPath, data, serverTimestampFields = []) => {
          staged.push({
            docPath: docPath.replace(/^\/+/, ''),
            data: structuredClone(data),
            serverTimestampFields,
            mustExist: true,
          });
        },
        set: (docPath, data, serverTimestampFields = []) => {
          staged.push({
            docPath: docPath.replace(/^\/+/, ''),
            data: structuredClone(data),
            serverTimestampFields,
          });
        },
      };

      const result = await fn(ctx);

      const nowIso = new Date().toISOString();
      for (const op of staged) {
        const exists = this.docs.has(op.docPath);
        if (op.mustExist === false && exists) {
          throw new WalletEngineError(409, 'ALREADY_EXISTS', `Document ${op.docPath} already exists`);
        }
        if (op.mustExist === true && !exists) {
          throw new WalletEngineError(404, 'NOT_FOUND', `Document ${op.docPath} does not exist`);
        }
        const nextDoc = structuredClone(op.data);
        for (const tsField of op.serverTimestampFields) {
          nextDoc[tsField] = nowIso;
        }
        this.docs.set(op.docPath, nextDoc);
      }

      return result;
    };

    const next = this.txChain.then(run, run);
    this.txChain = next.catch(() => undefined);
    return next;
  }
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function assertValidId(value: string, fieldName: string): string {
  const trimmed = (value || '').trim();
  if (!VALID_ID_RE.test(trimmed)) {
    throw new WalletEngineError(400, 'INVALID_ID', `Invalid ${fieldName}.`);
  }
  return trimmed;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((v): v is string => typeof v === 'string');
}

function preserveTimestampField(value: unknown): unknown {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return asFirestoreTimestamp(value);
  }
  return value;
}

function normalizeWalletForWrite(
  uid: string,
  existing: Record<string, unknown> | null,
  overrides: Partial<{
    balance: number;
    welcomeBonusClaimed: boolean;
    totalPurchasedMAD: number;
    proPassExpiresAt: unknown;
    priorityNeighborhoods: string[];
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

  const priorityNeighborhoods =
    overrides.priorityNeighborhoods ??
    (Array.isArray(existing?.priorityNeighborhoods)
      ? asStringArray(existing?.priorityNeighborhoods).slice(0, 2)
      : undefined);
  if (priorityNeighborhoods !== undefined) {
    out.priorityNeighborhoods = priorityNeighborhoods;
  }

  return out;
}

/**
 * Atomic, idempotent Maâlem lead unlock transaction:
 * 1. Verifies CIN badge on providers/{providerUid}
 * 2. Checks lead exists, clientPhoneVerified === true, not own lead
 * 3. Returns idempotently if already unlocked by this provider (0 extra charge)
 * 4. Enforces 3-artisan cap (maxUnlocks = 3) and auto-transitions status to closed_to_quotes at 3
 * 5. Atomically deducts creditCost, appends wallet_ledger/unlock_{leadId}_{uid}, updates lead
 * 6. Fetches and returns protected leads/{leadId}/private/contact
 */
export async function unlockLeadTransaction(
  store: WalletStoreAdapter,
  params: { leadId: string; providerUid: string; nowIso?: string }
): Promise<LeadUnlockResult> {
  const leadId = assertValidId(params.leadId, 'leadId');
  const providerUid = assertValidId(params.providerUid, 'providerUid');
  const nowIso = params.nowIso || new Date().toISOString();

  const txResult = await store.runTransaction(async (tx) => {
    const [providerSnap, leadSnap, flagsSnap] = await Promise.all([
      tx.get(`providers/${providerUid}`),
      tx.get(`leads/${leadId}`),
      tx.get('system_config/feature_flags'),
    ]);
    if (!providerSnap.exists || !providerSnap.data) {
      throw new WalletEngineError(
        403,
        'PROVIDER_PROFILE_REQUIRED',
        'Complete your Maâlem profile before unlocking leads.'
      );
    }
    if (providerSnap.data.verifiedBadge !== true) {
      throw new WalletEngineError(
        403,
        'CIN_NOT_VERIFIED',
        'CIN verification is required before unlocking client contacts.'
      );
    }

    if (!leadSnap.exists || !leadSnap.data) {
      throw new WalletEngineError(404, 'LEAD_NOT_FOUND', 'Lead not found.');
    }
    const lead = leadSnap.data;

    // Stage 1 defaults to requireClientPhoneOtp = false so Email/Google client leads can be unlocked;
    // Stage 2 enables strict phone OTP enforcement via system_config/feature_flags.
    const requireClientPhoneOtp =
      flagsSnap.exists && flagsSnap.data?.requireClientPhoneOtp === true;
    if (requireClientPhoneOtp && lead.clientPhoneVerified !== true) {
      throw new WalletEngineError(
        400,
        'CLIENT_PHONE_UNVERIFIED',
        'This lead does not have a verified Moroccan phone number.'
      );
    }
    if (lead.clientId === providerUid) {
      throw new WalletEngineError(400, 'OWN_LEAD', 'You cannot unlock your own job request.');
    }

    const unlockedBy = asStringArray(lead.unlockedBy);
    const creditCost = Math.max(1, Math.min(5, Math.round(Number(lead.creditCost || 1))));
    const maxUnlocks = Math.max(1, Math.min(5, Math.round(Number(lead.maxUnlocks || MAX_LEAD_UNLOCKS))));
    const currentStatus = String(lead.status || 'open') as LeadStatus;

    const walletSnap = await tx.get(`provider_wallets/${providerUid}`);
    const currentBalance = Number(walletSnap.data?.balance ?? 0);

    // Idempotent retry: already unlocked by this provider -> return without double charging
    if (unlockedBy.includes(providerUid)) {
      return {
        alreadyUnlocked: true,
        creditCostCharged: 0,
        newBalance: currentBalance,
        unlockedCount: unlockedBy.length,
        leadStatus: currentStatus,
      };
    }

    if (currentStatus !== 'open' || unlockedBy.length >= maxUnlocks) {
      throw new WalletEngineError(
        409,
        'LEAD_CLOSED_OR_FULL',
        `This lead has already reached the maximum of ${maxUnlocks} artisans.`
      );
    }

    if (!walletSnap.exists || !walletSnap.data || currentBalance < creditCost) {
      throw new WalletEngineError(
        402,
        'INSUFFICIENT_CREDITS',
        `Insufficient credits: ${creditCost} required, ${currentBalance} available.`
      );
    }

    const nextBalance = currentBalance - creditCost;
    const nextUnlockedBy = [...unlockedBy, providerUid];
    const nextUnlockedCount = nextUnlockedBy.length;
    const nextStatus: LeadStatus =
      nextUnlockedCount >= maxUnlocks ? 'closed_to_quotes' : 'open';

    const existingUnlockedAt =
      lead.unlockedAtByUid && typeof lead.unlockedAtByUid === 'object'
        ? { ...(lead.unlockedAtByUid as Record<string, unknown>) }
        : {};
    existingUnlockedAt[providerUid] = nowIso;

    const ledgerId = `unlock_${leadId}_${providerUid}`;
    const jobRef = String(lead.jobRef || leadId.slice(0, 8).toUpperCase());

    tx.update(
      `provider_wallets/${providerUid}`,
      normalizeWalletForWrite(providerUid, walletSnap.data, { balance: nextBalance }),
      ['updatedAt']
    );

    tx.create(
      `wallet_ledger/${ledgerId}`,
      {
        uid: providerUid,
        type: 'lead_unlock' satisfies WalletLedgerType,
        amount: -creditCost,
        referenceId: leadId,
        idempotencyKey: ledgerId,
        note: `Déblocage contact #${jobRef}`,
      },
      ['createdAt']
    );

    const updatedLead: Record<string, unknown> = {
      ...lead,
      createdAt: preserveTimestampField(lead.createdAt),
      unlockedCount: nextUnlockedCount,
      unlockedBy: nextUnlockedBy,
      unlockedAtByUid: existingUnlockedAt,
      status: nextStatus,
    };
    delete updatedLead.updatedAt;

    tx.update(`leads/${leadId}`, updatedLead, ['updatedAt']);

    return {
      alreadyUnlocked: false,
      creditCostCharged: creditCost,
      newBalance: nextBalance,
      unlockedCount: nextUnlockedCount,
      leadStatus: nextStatus,
    };
  });

  // Read private contact after commit (now authorized by leads/{leadId}/private/contact Master Gate)
  const contactSnap = await store.getDocument(`leads/${leadId}/private/contact`);
  if (!contactSnap.exists || !contactSnap.data) {
    throw new WalletEngineError(
      404,
      'CONTACT_NOT_FOUND',
      'Lead unlocked, but private contact details were not found.'
    );
  }
  const c = contactSnap.data;
  const contact: LeadPrivateContact = {
    clientId: String(c.clientId || ''),
    clientName: String(c.clientName || 'Client'),
    clientPhone: String(c.clientPhone || ''),
    clientWhatsapp: String(c.clientWhatsapp || c.clientPhone || ''),
    exactAddress: typeof c.exactAddress === 'string' ? c.exactAddress : undefined,
    updatedAtIso: String(c.updatedAt || nowIso),
  };

  return {
    ...txResult,
    leadId,
    contact,
  };
}

/**
 * Creates a Stage 1 manual cash-friendly credit top-up request (Virement / CashPlus / Wafacash).
 * Bootstraps the provider's wallet at 0 credits with a deterministic MK-XXXX code if not yet created.
 */
export async function createTopupRequestTransaction(
  store: WalletStoreAdapter,
  params: {
    uid: string;
    packId: string;
    method: string;
    receiptUrl?: string | null;
    providerName?: string;
    reqId?: string;
  }
): Promise<TopupRequest> {
  const uid = assertValidId(params.uid, 'uid');
  if (params.packId !== 'depart' && params.packId !== 'artisan' && params.packId !== 'equipe') {
    throw new WalletEngineError(400, 'INVALID_PACK', 'Unknown credit pack.');
  }
  if (
    params.method !== 'virement' &&
    params.method !== 'cashplus' &&
    params.method !== 'wafacash'
  ) {
    throw new WalletEngineError(400, 'INVALID_METHOD', 'Unsupported payment method.');
  }
  const method = params.method as TopupMethod;
  const receiptUrl =
    typeof params.receiptUrl === 'string' && /^https:\/\/.{4,2040}$/.test(params.receiptUrl.trim())
      ? params.receiptUrl.trim()
      : null;
  const providerName =
    typeof params.providerName === 'string' && params.providerName.trim().length > 0
      ? params.providerName.trim().slice(0, 100)
      : undefined;

  const reqId = assertValidId(
    params.reqId || `topup_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    'reqId'
  );

  return store.runTransaction(async (tx) => {
    const [walletSnap, pricingSnap] = await Promise.all([
      tx.get(`provider_wallets/${uid}`),
      tx.get('system_config/pricing'),
    ]);
    const pack = getCreditPackById(
      params.packId,
      pricingSnap.exists ? (pricingSnap.data as DynamicPricingConfigInput) : null
    );
    if (!pack) {
      throw new WalletEngineError(400, 'INVALID_PACK', 'Unknown credit pack.');
    }

    let artisanRefCode = generateArtisanRefCode(uid);
    if (!walletSnap.exists || !walletSnap.data) {
      tx.create(
        `provider_wallets/${uid}`,
        normalizeWalletForWrite(uid, null, {
          balance: 0,
          welcomeBonusClaimed: false,
          totalPurchasedMAD: 0,
          proPassExpiresAt: null,
        }),
        ['updatedAt']
      );
    } else if (typeof walletSnap.data.artisanRefCode === 'string') {
      artisanRefCode = walletSnap.data.artisanRefCode;
    }

    const reqDoc: Record<string, unknown> = {
      uid,
      artisanRefCode,
      ...(providerName ? { providerName } : {}),
      packId: pack.id,
      amountMAD: pack.priceMad,
      creditsToGrant: pack.credits,
      method,
      receiptUrl,
      status: 'pending',
      reviewedAt: null,
      reviewedBy: null,
    };

    tx.create(`topup_requests/${reqId}`, reqDoc, ['createdAt']);

    return {
      id: reqId,
      uid,
      artisanRefCode,
      providerName,
      packId: pack.id as TopupPackId,
      amountMAD: pack.priceMad,
      creditsToGrant: pack.credits,
      method,
      receiptUrl,
      status: 'pending',
      createdAtIso: new Date().toISOString(),
      reviewedAtIso: null,
      reviewedBy: null,
    };
  });
}

/**
 * Admin-only atomic top-up approval:
 * Validates pending status & idempotency ledger key, credits provider_wallets/{uid},
 * increments totalPurchasedMAD, and appends an immutable wallet_ledger entry.
 */
export interface AtomicAuditWrite {
  docPath: string;
  data: Record<string, unknown>;
}

export async function approveTopupTransaction(
  store: WalletStoreAdapter,
  params: {
    reqId: string;
    adminUid: string;
    auditHook?: (ctx: {
      req: Record<string, unknown>;
      result: TopupDecisionResult;
    }) => AtomicAuditWrite | null;
  }
): Promise<TopupDecisionResult> {
  const reqId = assertValidId(params.reqId, 'reqId');
  const adminUid = assertValidId(params.adminUid, 'adminUid');

  return store.runTransaction(async (tx) => {
    const reqSnap = await tx.get(`topup_requests/${reqId}`);
    if (!reqSnap.exists || !reqSnap.data) {
      throw new WalletEngineError(404, 'TOPUP_NOT_FOUND', 'Top-up request not found.');
    }
    const req = reqSnap.data;
    if (req.status !== 'pending') {
      throw new WalletEngineError(
        409,
        'TOPUP_ALREADY_REVIEWED',
        `Top-up request is already ${String(req.status)}.`
      );
    }

    const uid = assertValidId(String(req.uid || ''), 'uid');
    const creditsToGrant = Math.round(Number(req.creditsToGrant || 0));
    const amountMAD = Math.round(Number(req.amountMAD || 0));
    const method = String(req.method || 'virement') as TopupMethod;
    const ledgerId = `topup_${reqId}`;

    const existingLedger = await tx.get(`wallet_ledger/${ledgerId}`);
    if (existingLedger.exists) {
      throw new WalletEngineError(409, 'TOPUP_ALREADY_CREDITED', 'Top-up already credited.');
    }

    const walletSnap = await tx.get(`provider_wallets/${uid}`);
    const nextBalance = Number(walletSnap.data?.balance ?? 0) + creditsToGrant;
    const nextTotalMad = Number(walletSnap.data?.totalPurchasedMAD ?? 0) + amountMAD;

    const ledgerType: WalletLedgerType =
      method === 'cashplus'
        ? 'topup_cashplus'
        : method === 'wafacash'
        ? 'topup_wafacash'
        : 'topup_virement';

    const updatedReq: Record<string, unknown> = {
      ...req,
      createdAt: preserveTimestampField(req.createdAt),
      status: 'approved',
      reviewedBy: adminUid,
    };
    delete updatedReq.reviewedAt;

    tx.update(`topup_requests/${reqId}`, updatedReq, ['reviewedAt']);

    const walletPayload = normalizeWalletForWrite(uid, walletSnap.data, {
      balance: nextBalance,
      totalPurchasedMAD: nextTotalMad,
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
        type: ledgerType,
        amount: creditsToGrant,
        referenceId: reqId,
        idempotencyKey: ledgerId,
        note: `Recharge ${String(req.packId)} (${amountMAD} DH — ${method})`,
      },
      ['createdAt']
    );

    const decisionResult: TopupDecisionResult = {
      reqId,
      status: 'approved',
      uid,
      creditsGranted: creditsToGrant,
      newBalance: nextBalance,
    };

    const auditWrite = params.auditHook?.({ req, result: decisionResult });
    if (auditWrite) {
      tx.create(auditWrite.docPath, auditWrite.data, ['createdAt']);
    }

    return decisionResult;
  });
}

/**
 * Admin-only atomic top-up rejection.
 */
export async function rejectTopupTransaction(
  store: WalletStoreAdapter,
  params: {
    reqId: string;
    adminUid: string;
    reason?: string;
    auditHook?: (ctx: {
      req: Record<string, unknown>;
      result: TopupDecisionResult;
    }) => AtomicAuditWrite | null;
  }
): Promise<TopupDecisionResult> {
  const reqId = assertValidId(params.reqId, 'reqId');
  const adminUid = assertValidId(params.adminUid, 'adminUid');
  const reason = (params.reason || '').trim().slice(0, 300);

  return store.runTransaction(async (tx) => {
    const reqSnap = await tx.get(`topup_requests/${reqId}`);
    if (!reqSnap.exists || !reqSnap.data) {
      throw new WalletEngineError(404, 'TOPUP_NOT_FOUND', 'Top-up request not found.');
    }
    const req = reqSnap.data;
    if (req.status !== 'pending') {
      throw new WalletEngineError(
        409,
        'TOPUP_ALREADY_REVIEWED',
        `Top-up request is already ${String(req.status)}.`
      );
    }

    const updatedReq: Record<string, unknown> = {
      ...req,
      createdAt: preserveTimestampField(req.createdAt),
      status: 'rejected',
      reviewedBy: adminUid,
      ...(reason ? { rejectionReason: reason } : {}),
    };
    delete updatedReq.reviewedAt;

    tx.update(`topup_requests/${reqId}`, updatedReq, ['reviewedAt']);

    const decisionResult: TopupDecisionResult = {
      reqId,
      status: 'rejected',
      uid: String(req.uid || ''),
      creditsGranted: 0,
    };

    const auditWrite = params.auditHook?.({ req, result: decisionResult });
    if (auditWrite) {
      tx.create(auditWrite.docPath, auditWrite.data, ['createdAt']);
    }

    return decisionResult;
  });
}

/**
 * Idempotent Welcome Bonus grant (+3 credits once when a Maâlem's CIN is verified).
 */
export async function grantWelcomeBonusTransaction(
  store: WalletStoreAdapter,
  params: { providerUid: string; adminUid: string }
): Promise<WelcomeBonusResult> {
  const providerUid = assertValidId(params.providerUid, 'providerUid');
  assertValidId(params.adminUid, 'adminUid');

  return store.runTransaction(async (tx) => {
    const ledgerId = `welcome_bonus_${providerUid}`;
    const [walletSnap, ledgerSnap, pricingSnap] = await Promise.all([
      tx.get(`provider_wallets/${providerUid}`),
      tx.get(`wallet_ledger/${ledgerId}`),
      tx.get('system_config/pricing'),
    ]);

    const currentBalance = Number(walletSnap.data?.balance ?? 0);
    const welcomeBonusCredits = resolveWelcomeBonusCredits(
      pricingSnap.exists ? (pricingSnap.data as DynamicPricingConfigInput) : null
    );
    if (
      walletSnap.data?.welcomeBonusClaimed === true ||
      ledgerSnap.exists ||
      welcomeBonusCredits <= 0
    ) {
      return {
        uid: providerUid,
        granted: false,
        creditsGranted: 0,
        newBalance: currentBalance,
      };
    }

    const nextBalance = currentBalance + welcomeBonusCredits;
    const walletPayload = normalizeWalletForWrite(providerUid, walletSnap.data, {
      balance: nextBalance,
      welcomeBonusClaimed: true,
    });
    if (walletSnap.exists) {
      tx.update(`provider_wallets/${providerUid}`, walletPayload, ['updatedAt']);
    } else {
      tx.create(`provider_wallets/${providerUid}`, walletPayload, ['updatedAt']);
    }

    tx.create(
      `wallet_ledger/${ledgerId}`,
      {
        uid: providerUid,
        type: 'welcome_bonus' satisfies WalletLedgerType,
        amount: welcomeBonusCredits,
        referenceId: providerUid,
        idempotencyKey: ledgerId,
        note: `Pack Découverte — Bonus de bienvenue CIN vérifiée (+${welcomeBonusCredits} crédits)`,
      },
      ['createdAt']
    );

    return {
      uid: providerUid,
      granted: true,
      creditsGranted: welcomeBonusCredits,
      newBalance: nextBalance,
    };
  });
}

/**
 * Allows an unlocked Maâlem to flag a lead's client phone as unreachable/fake within 12h of unlock.
 * Once >= 2 unlocked artisans flag the lead, it becomes automatically eligible for credit refund protection.
 */
export async function flagLeadUnreachableTransaction(
  store: WalletStoreAdapter,
  params: { leadId: string; providerUid: string; nowMs?: number }
): Promise<{ leadId: string; flaggedCount: number; eligibleForRefund: boolean }> {
  const leadId = assertValidId(params.leadId, 'leadId');
  const providerUid = assertValidId(params.providerUid, 'providerUid');
  const nowMs = params.nowMs ?? Date.now();

  return store.runTransaction(async (tx) => {
    const leadSnap = await tx.get(`leads/${leadId}`);
    if (!leadSnap.exists || !leadSnap.data) {
      throw new WalletEngineError(404, 'LEAD_NOT_FOUND', 'Lead not found.');
    }
    const lead = leadSnap.data;
    const unlockedBy = asStringArray(lead.unlockedBy);
    if (!unlockedBy.includes(providerUid)) {
      throw new WalletEngineError(
        403,
        'NOT_UNLOCKED_BY_PROVIDER',
        'Only artisans who unlocked this lead can report an unreachable phone.'
      );
    }

    const unlockedAtMap =
      lead.unlockedAtByUid && typeof lead.unlockedAtByUid === 'object'
        ? (lead.unlockedAtByUid as Record<string, unknown>)
        : {};
    const unlockedAtIso =
      typeof unlockedAtMap[providerUid] === 'string'
        ? String(unlockedAtMap[providerUid])
        : undefined;
    if (unlockedAtIso && !isUnreachableFlagWindowOpen(unlockedAtIso, nowMs)) {
      throw new WalletEngineError(
        400,
        'FLAG_WINDOW_EXPIRED',
        'Unreachable reports must be submitted within 12 hours of unlocking.'
      );
    }

    const currentFlags = asStringArray(lead.unreachableFlags);
    if (currentFlags.includes(providerUid)) {
      return {
        leadId,
        flaggedCount: currentFlags.length,
        eligibleForRefund: currentFlags.length >= UNREACHABLE_REFUND_THRESHOLD,
      };
    }

    const nextFlags = [...currentFlags, providerUid].slice(0, MAX_LEAD_UNLOCKS);
    const updatedLead: Record<string, unknown> = {
      ...lead,
      createdAt: preserveTimestampField(lead.createdAt),
      unreachableFlags: nextFlags,
    };
    delete updatedLead.updatedAt;

    tx.update(`leads/${leadId}`, updatedLead, ['updatedAt']);

    return {
      leadId,
      flaggedCount: nextFlags.length,
      eligibleForRefund: nextFlags.length >= UNREACHABLE_REFUND_THRESHOLD,
    };
  });
}

/**
 * Admin-triggered (or auto-triggered on >=2 unreachable flags / cancellation) atomic credit refund.
 * Refunds each unlocked artisan at most once using deterministic idempotencyKey `refund_{leadId}_{uid}`.
 */
export async function refundLeadTransaction(
  store: WalletStoreAdapter,
  params: {
    leadId: string;
    adminUid: string;
    reason?: string;
    targetProviderUids?: string[];
    auditHook?: (ctx: {
      lead: Record<string, unknown>;
      result: LeadRefundResult;
    }) => AtomicAuditWrite | null;
  }
): Promise<LeadRefundResult> {
  const leadId = assertValidId(params.leadId, 'leadId');
  assertValidId(params.adminUid, 'adminUid');
  const noteReason =
    (params.reason || '').trim().slice(0, 220) ||
    'Remboursement automatique (demande annulée ou numéro injoignable)';

  return store.runTransaction(async (tx) => {
    const leadSnap = await tx.get(`leads/${leadId}`);
    if (!leadSnap.exists || !leadSnap.data) {
      throw new WalletEngineError(404, 'LEAD_NOT_FOUND', 'Lead not found.');
    }
    const lead = leadSnap.data;
    const unlockedBy = asStringArray(lead.unlockedBy);
    const alreadyRefunded = new Set(asStringArray(lead.refundedUids));
    const creditCost = Math.max(1, Math.min(5, Math.round(Number(lead.creditCost || 1))));
    const jobRef = String(lead.jobRef || leadId.slice(0, 8).toUpperCase());

    const candidates = (params.targetProviderUids?.length
      ? params.targetProviderUids.filter((u) => unlockedBy.includes(u))
      : unlockedBy
    ).filter((u) => !alreadyRefunded.has(u));

    // Read all target wallets & ledger docs BEFORE issuing any writes (Firestore tx requirement)
    const pendingRefunds: Array<{
      uid: string;
      ledgerId: string;
      walletExists: boolean;
      walletData: Record<string, unknown> | null;
    }> = [];

    for (const uid of candidates) {
      const ledgerId = `refund_${leadId}_${uid}`;
      const [ledgerSnap, walletSnap] = await Promise.all([
        tx.get(`wallet_ledger/${ledgerId}`),
        tx.get(`provider_wallets/${uid}`),
      ]);
      if (!ledgerSnap.exists) {
        pendingRefunds.push({
          uid,
          ledgerId,
          walletExists: walletSnap.exists,
          walletData: walletSnap.data,
        });
      }
    }

    const refundedProviderUids: string[] = [];
    for (const item of pendingRefunds) {
      const nextBalance = Number(item.walletData?.balance ?? 0) + creditCost;
      const walletPayload = normalizeWalletForWrite(item.uid, item.walletData, {
        balance: nextBalance,
      });
      if (item.walletExists) {
        tx.update(`provider_wallets/${item.uid}`, walletPayload, ['updatedAt']);
      } else {
        tx.create(`provider_wallets/${item.uid}`, walletPayload, ['updatedAt']);
      }

      tx.create(
        `wallet_ledger/${item.ledgerId}`,
        {
          uid: item.uid,
          type: 'refund' satisfies WalletLedgerType,
          amount: creditCost,
          referenceId: leadId,
          idempotencyKey: item.ledgerId,
          note: `Remboursement #${jobRef} — ${noteReason}`.slice(0, 300),
        },
        ['createdAt']
      );
      refundedProviderUids.push(item.uid);
      alreadyRefunded.add(item.uid);
    }

    const updatedLead: Record<string, unknown> = {
      ...lead,
      createdAt: preserveTimestampField(lead.createdAt),
      refundedUids: Array.from(alreadyRefunded).slice(0, MAX_LEAD_UNLOCKS),
      status: 'refunded' satisfies LeadStatus,
    };
    delete updatedLead.updatedAt;

    tx.update(`leads/${leadId}`, updatedLead, ['updatedAt']);

    const refundResult: LeadRefundResult = {
      leadId,
      refundedProviderUids,
      totalCreditsRefunded: refundedProviderUids.length * creditCost,
      leadStatus: 'refunded',
    };

    const auditWrite = params.auditHook?.({ lead, result: refundResult });
    if (auditWrite) {
      tx.create(auditWrite.docPath, auditWrite.data, ['createdAt']);
    }

    return refundResult;
  });
}
