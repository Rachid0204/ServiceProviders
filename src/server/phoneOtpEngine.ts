import crypto from 'node:crypto';
import { normalizeMoroccanPhone } from '../utils/marketplace.ts';
import { WalletEngineError, type WalletStoreAdapter } from './walletEngine.ts';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;

export interface IssuePhoneOtpResult {
  phoneE164: string;
  code: string;
  expiresAtIso: string;
  expiresInSec: number;
  cooldownSec: number;
}

export interface VerifyPhoneOtpResult {
  verified: true;
  phoneE164: string;
}

export interface StampPhoneClaimResult {
  uid: string;
  phoneVerifiedE164: string;
  customAttributesJson: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MOROCCO_E164_RE = /^\+212[5-7][0-9]{8}$/;

function assertSafeUid(uid: string): string {
  const clean = (uid || '').trim();
  if (!VALID_ID_RE.test(clean)) {
    throw new WalletEngineError(400, 'INVALID_UID', 'Invalid user identifier.');
  }
  return clean;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashPhoneOtpCode(params: {
  uid: string;
  phoneE164: string;
  code: string;
  secret: string;
}): string {
  const secret = (params.secret || '').trim();
  if (!secret) {
    throw new WalletEngineError(
      503,
      'OTP_SECRET_MISSING',
      'Phone OTP secret is not configured.'
    );
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`${params.uid}:${params.phoneE164}:${params.code}`)
    .digest('hex');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export async function issuePhoneOtpChallenge(
  store: WalletStoreAdapter,
  params: {
    uid: string;
    rawPhone: string;
    secret: string;
    nowMs?: number;
  }
): Promise<IssuePhoneOtpResult> {
  const uid = assertSafeUid(params.uid);
  const secret = (params.secret || '').trim();
  if (!secret) {
    throw new WalletEngineError(
      503,
      'OTP_GATEWAY_UNAVAILABLE',
      'Phone OTP service is not configured.'
    );
  }

  const normalized = normalizeMoroccanPhone(params.rawPhone);
  if (!MOROCCO_E164_RE.test(normalized)) {
    throw new WalletEngineError(
      400,
      'INVALID_MOROCCAN_PHONE',
      'Numéro marocain invalide. Format attendu : +212 6/7/5 XX XX XX XX.'
    );
  }

  const nowMs = params.nowMs ?? Date.now();
  const code = generateSixDigitOtp();
  const codeHash = hashPhoneOtpCode({ uid, phoneE164: normalized, code, secret });
  const expiresAtMs = nowMs + OTP_TTL_MS;
  const expiresAtIso = new Date(expiresAtMs).toISOString();

  await store.runTransaction(async (tx) => {
    const existingSnap = await tx.get(`phone_otp_challenges/${uid}`);
    const existing = existingSnap.exists ? existingSnap.data : null;

    if (existing) {
      const lastSentAtMs = Number(existing.lastSentAtMs ?? 0);
      if (lastSentAtMs > 0 && nowMs - lastSentAtMs < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - (nowMs - lastSentAtMs)) / 1000));
        throw new WalletEngineError(
          429,
          'OTP_COOLDOWN',
          `Veuillez patienter ${waitSec}s avant de demander un nouveau code.`
        );
      }
    }

    const windowStartMs = Number(existing?.hourWindowStartMs ?? 0);
    const sameWindow = windowStartMs > 0 && nowMs - windowStartMs < 60 * 60 * 1000;
    const sentCountInWindow = sameWindow ? Number(existing?.sentCountInWindow ?? 0) : 0;
    if (sentCountInWindow >= OTP_MAX_PER_HOUR) {
      throw new WalletEngineError(
        429,
        'OTP_HOURLY_LIMIT',
        'Limite horaire d’envoi atteinte. Réessayez dans une heure.'
      );
    }

    tx.set(
      `phone_otp_challenges/${uid}`,
      {
        uid,
        phoneE164: normalized,
        codeHash,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        lastSentAtMs: nowMs,
        expiresAtMs,
        expiresAtIso,
        hourWindowStartMs: sameWindow ? windowStartMs : nowMs,
        sentCountInWindow: sentCountInWindow + 1,
        consumed: false,
      },
      ['updatedAt']
    );
  });

  return {
    phoneE164: normalized,
    code,
    expiresAtIso,
    expiresInSec: Math.round(OTP_TTL_MS / 1000),
    cooldownSec: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export async function verifyPhoneOtpChallenge(
  store: WalletStoreAdapter,
  params: {
    uid: string;
    rawPhone: string;
    code: string;
    secret: string;
    nowMs?: number;
  }
): Promise<VerifyPhoneOtpResult> {
  const uid = assertSafeUid(params.uid);
  const secret = (params.secret || '').trim();
  if (!secret) {
    throw new WalletEngineError(
      503,
      'OTP_GATEWAY_UNAVAILABLE',
      'Phone OTP service is not configured.'
    );
  }

  const normalized = normalizeMoroccanPhone(params.rawPhone);
  if (!MOROCCO_E164_RE.test(normalized)) {
    throw new WalletEngineError(
      400,
      'INVALID_MOROCCAN_PHONE',
      'Numéro marocain invalide.'
    );
  }

  const cleanCode = (params.code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new WalletEngineError(
      400,
      'INVALID_OTP_FORMAT',
      'Veuillez saisir le code à 6 chiffres reçu sur WhatsApp.'
    );
  }

  const nowMs = params.nowMs ?? Date.now();
  const expectedHash = hashPhoneOtpCode({
    uid,
    phoneE164: normalized,
    code: cleanCode,
    secret,
  });

  const outcome = await store.runTransaction(async (tx) => {
    const snap = await tx.get(`phone_otp_challenges/${uid}`);
    if (!snap.exists || !snap.data) {
      throw new WalletEngineError(
        400,
        'OTP_NOT_FOUND',
        'Aucun code actif trouvé. Demandez un nouveau code.'
      );
    }
    const existing = snap.data;

    if (existing.consumed === true) {
      throw new WalletEngineError(
        400,
        'OTP_ALREADY_USED',
        'Ce code a déjà été utilisé. Demandez un nouveau code.'
      );
    }
    if (String(existing.phoneE164 || '') !== normalized) {
      throw new WalletEngineError(
        400,
        'OTP_PHONE_MISMATCH',
        'Le numéro ne correspond pas au code envoyé.'
      );
    }
    if (Number(existing.expiresAtMs ?? 0) <= nowMs) {
      throw new WalletEngineError(
        400,
        'OTP_EXPIRED',
        'Ce code a expiré. Demandez un nouveau code.'
      );
    }

    const attempts = Number(existing.attempts ?? 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      throw new WalletEngineError(
        429,
        'OTP_MAX_ATTEMPTS',
        'Nombre maximal de tentatives atteint. Demandez un nouveau code.'
      );
    }

    const matched = timingSafeEqualHex(String(existing.codeHash || ''), expectedHash);
    if (!matched) {
      tx.update(
        `phone_otp_challenges/${uid}`,
        {
          ...existing,
          attempts: attempts + 1,
        },
        ['updatedAt']
      );
      return {
        matched: false as const,
        attemptsRemaining: Math.max(0, OTP_MAX_ATTEMPTS - (attempts + 1)),
      };
    }

    tx.update(
      `phone_otp_challenges/${uid}`,
      {
        ...existing,
        attempts: attempts + 1,
        consumed: true,
        verifiedAtMs: nowMs,
      },
      ['updatedAt']
    );
    return { matched: true as const };
  });

  if (!outcome.matched) {
    throw new WalletEngineError(
      400,
      'OTP_INVALID_CODE',
      `Code incorrect. Tentatives restantes : ${outcome.attemptsRemaining}.`
    );
  }

  return {
    verified: true,
    phoneE164: normalized,
  };
}

/**
 * Merges `phoneVerifiedE164` & `phoneVerifiedAt` into Firebase Auth Custom Claims
 * while strictly preserving all existing custom claims (`admin`, `adminRole`, etc.).
 */
export async function stampVerifiedPhoneCustomClaim(params: {
  projectId: string;
  accessToken: string;
  uid: string;
  phoneE164: string;
  fetchFn?: typeof fetch;
  nowMs?: number;
}): Promise<StampPhoneClaimResult> {
  const uid = assertSafeUid(params.uid);
  const projectId = (params.projectId || '').trim();
  const accessToken = (params.accessToken || '').trim();
  const phoneE164 = normalizeMoroccanPhone(params.phoneE164);

  if (!projectId || !accessToken) {
    throw new WalletEngineError(
      503,
      'OTP_AUTH_UNAVAILABLE',
      'Service account authentication unavailable to stamp verified phone claim.'
    );
  }
  if (!MOROCCO_E164_RE.test(phoneE164)) {
    throw new WalletEngineError(400, 'INVALID_MOROCCAN_PHONE', 'Invalid E.164 Moroccan phone.');
  }

  const fetchImpl = params.fetchFn ?? fetch;
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const baseUrl = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}`;

  const lookupRes = await fetchImpl(`${baseUrl}/accounts:lookup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ localId: [uid] }),
  });

  if (!lookupRes.ok) {
    const errText = await lookupRes.text().catch(() => '');
    throw new WalletEngineError(
      502,
      'IDENTITY_TOOLKIT_LOOKUP_FAILED',
      `Failed to read Firebase user claims (${lookupRes.status}): ${errText.slice(0, 120)}`
    );
  }

  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; customAttributes?: string }>;
  };
  const existingAttrsRaw = lookupJson.users?.[0]?.customAttributes;
  let existingClaims: Record<string, unknown> = {};
  if (typeof existingAttrsRaw === 'string' && existingAttrsRaw.trim()) {
    try {
      const parsed = JSON.parse(existingAttrsRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        existingClaims = parsed as Record<string, unknown>;
      }
    } catch {
      existingClaims = {};
    }
  }

  const mergedClaims = {
    ...existingClaims,
    phoneVerifiedE164: phoneE164,
    phoneVerifiedAt: nowSec,
  };
  const customAttributesJson = JSON.stringify(mergedClaims);

  const updateRes = await fetchImpl(`${baseUrl}/accounts:update`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      localId: uid,
      customAttributes: customAttributesJson,
    }),
  });

  if (!updateRes.ok) {
    const errText = await updateRes.text().catch(() => '');
    throw new WalletEngineError(
      502,
      'IDENTITY_TOOLKIT_UPDATE_FAILED',
      `Failed to update Firebase custom claims (${updateRes.status}): ${errText.slice(0, 120)}`
    );
  }

  return {
    uid,
    phoneVerifiedE164: phoneE164,
    customAttributesJson,
  };
}
