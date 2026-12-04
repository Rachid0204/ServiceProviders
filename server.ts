import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import {
  buildProviderJobQuotePath,
  buildProviderJobQuoteUrl,
  buildWhatsAppLeadAlertDeeplink,
  buildWhatsAppLeadAlertMessage,
  sanitizeAppOrigin,
  validateLeadAlertDispatchPayload,
  type LeadAlertChannel,
  type LeadAlertDispatchSummary,
  type LeadAlertRecipientResult,
} from './src/utils/whatsappLeadAlerts.ts';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  getTodayIsoDate,
  maskMoroccanPhone,
  normalizeMoroccanPhone,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
} from './src/utils/marketplace.ts';
import {
  FirestoreRestClient,
  FirestoreRestError,
} from './src/server/firestoreRestClient.ts';
import {
  FirestoreRestWalletStore,
  WalletEngineError,
  createTopupRequestTransaction,
  flagLeadUnreachableTransaction,
  grantWelcomeBonusTransaction,
  unlockLeadTransaction,
} from './src/server/walletEngine.ts';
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
} from './src/server/adminEngine.ts';
import { normalizeAdminRole } from './src/utils/adminDashboardHelpers.ts';
import type {
  AdminRole,
  AdminTimeRange,
  AdminUserStatusPatchPayload,
  SystemConfigSectionId,
} from './src/types/admin.ts';

const ROOT_DIR = import.meta.dirname;
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function resolveFirebaseProjectId(): string {
  const fromEnv = process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) return parsed.projectId;
  } catch {
    // fallback below
  }
  return 'serviceproviders-530c4';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (certCache && Date.now() < certCache.expiresAtMs) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Unable to fetch Firebase public certificates.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const ttlMs = (maxAgeMatch ? Number(maxAgeMatch[1]) : 3600) * 1000;
  certCache = {
    certs,
    expiresAtMs: Date.now() + Math.max(60_000, Math.min(ttlMs, 21_600_000)),
  };
  return certs;
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  isAdminClaim: boolean;
  adminRoleClaim: AdminRole | null;
  idToken: string;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'wahbi.rachid@gmail.com';

async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      phone_number?: string;
      admin?: boolean;
      adminRole?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload.email_verified !== true && !payload.phone_number) return null;

    const certs = await getGooglePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = Buffer.from(parts[2], 'base64url');
    if (!verifier.verify(pem, signature)) return null;

    return {
      uid: payload.sub,
      email: payload.email,
      isAdminClaim: payload.admin === true,
      adminRoleClaim: normalizeAdminRole(payload.adminRole),
      idToken: token,
    };
  } catch {
    return null;
  }
}

async function resolveVerifiedAdminRole(
  user: VerifiedFirebaseUser,
  client: FirestoreRestClient
): Promise<AdminRole | null> {
  if (user.isAdminClaim) {
    return user.adminRoleClaim || 'super_admin';
  }
  if (user.email && user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return 'super_admin';
  }
  try {
    const adminDoc = await client.getDocument(`admins/${user.uid}`);
    if (!adminDoc.exists) return null;
    return (
      normalizeAdminRole(adminDoc.data?.adminRole) ||
      normalizeAdminRole(adminDoc.data?.role) ||
      'super_admin'
    );
  } catch {
    return null;
  }
}

async function requireAdminRequest(
  req: Request,
  res: Response,
  allowedRoles: readonly AdminRole[]
): Promise<{
  verifiedUser: VerifiedFirebaseUser;
  actor: AdminActorContext;
  client: FirestoreRestClient;
  store: FirestoreRestWalletStore;
} | null> {
  const verifiedUser = await verifyFirebaseBearerToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    return null;
  }
  const client = new FirestoreRestClient(verifiedUser.idToken);
  const resolvedRole = await resolveVerifiedAdminRole(verifiedUser, client);
  if (!resolvedRole) {
    res.status(403).json({ error: 'Admin privileges required.', code: 'FORBIDDEN' });
    return null;
  }
  if (!allowedRoles.includes(resolvedRole)) {
    res.status(403).json({
      error: `Role '${resolvedRole}' is not authorized for this action.`,
      code: 'INSUFFICIENT_ADMIN_ROLE',
    });
    return null;
  }
  return {
    verifiedUser,
    actor: {
      uid: verifiedUser.uid,
      email: verifiedUser.email || 'admin@moul-lkhedma.ma',
      role: resolvedRole,
    },
    client,
    store: new FirestoreRestWalletStore(client),
  };
}

function sendWalletRouteError(res: Response, err: unknown): void {
  if (err instanceof WalletEngineError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof FirestoreRestError) {
    const status = err.status === 403 ? 403 : err.status === 404 ? 404 : err.status === 409 ? 409 : 500;
    res.status(status).json({
      error:
        status === 403
          ? 'Action refused by Firestore security rules.'
          : 'Database transaction error. Please try again.',
      code: `FIRESTORE_${err.status}`,
    });
    return;
  }
  res.status(500).json({ error: 'Unexpected wallet transaction error.', code: 'INTERNAL_ERROR' });
}

// Sliding-window rate limiter per verified UID (memory-bounded)
const rateBuckets = new Map<string, number[]>();

function isRateLimited(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(bucketKey, timestamps);
    return true;
  }
  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  if (rateBuckets.size > 5000) {
    for (const [k, vals] of rateBuckets.entries()) {
      if (vals.every((ts) => ts <= cutoff)) rateBuckets.delete(k);
    }
  }
  return false;
}

type ConfiguredGateway = 'whatsapp_cloud' | 'twilio_whatsapp' | null;

// Centralized server-side WhatsApp gateway configuration.
// Configure live credentials via environment variables on Cloud Run / .env (never commit real secrets).
const PLACEHOLDER_RE = /^(|YOUR_.*|MY_.*|REPLACE_.*)$/i;

function readServerConfigVar(envKey: string, fallback = ''): string {
  const raw = (process.env[envKey] ?? fallback).trim();
  return PLACEHOLDER_RE.test(raw) ? '' : raw;
}

const DEFAULT_WHATSAPP_ENV_PLACEHOLDERS = {
  APP_URL: 'https://ais-pre-w3pz4e4zoz6q7repcnieuy-783997116115.europe-west2.run.app',
  WHATSAPP_ACCESS_TOKEN: 'YOUR_META_WHATSAPP_ACCESS_TOKEN',
  WHATSAPP_PHONE_NUMBER_ID: 'YOUR_META_WHATSAPP_PHONE_NUMBER_ID',
  TWILIO_ACCOUNT_SID: 'YOUR_TWILIO_ACCOUNT_SID',
  TWILIO_AUTH_TOKEN: 'YOUR_TWILIO_AUTH_TOKEN',
  TWILIO_WHATSAPP_FROM: 'YOUR_TWILIO_WHATSAPP_FROM',
} as const;

function getWhatsAppGatewayConfig() {
  return {
    metaAccessToken: readServerConfigVar(
      'WHATSAPP_ACCESS_TOKEN',
      DEFAULT_WHATSAPP_ENV_PLACEHOLDERS.WHATSAPP_ACCESS_TOKEN
    ),
    metaPhoneNumberId: readServerConfigVar(
      'WHATSAPP_PHONE_NUMBER_ID',
      DEFAULT_WHATSAPP_ENV_PLACEHOLDERS.WHATSAPP_PHONE_NUMBER_ID
    ),
    twilioAccountSid: readServerConfigVar(
      'TWILIO_ACCOUNT_SID',
      DEFAULT_WHATSAPP_ENV_PLACEHOLDERS.TWILIO_ACCOUNT_SID
    ),
    twilioAuthToken: readServerConfigVar(
      'TWILIO_AUTH_TOKEN',
      DEFAULT_WHATSAPP_ENV_PLACEHOLDERS.TWILIO_AUTH_TOKEN
    ),
    twilioWhatsappFrom: readServerConfigVar(
      'TWILIO_WHATSAPP_FROM',
      DEFAULT_WHATSAPP_ENV_PLACEHOLDERS.TWILIO_WHATSAPP_FROM
    ),
  };
}

function detectConfiguredGateway(): ConfiguredGateway {
  const cfg = getWhatsAppGatewayConfig();
  if (cfg.metaAccessToken && /^\d{5,32}$/.test(cfg.metaPhoneNumberId)) {
    return 'whatsapp_cloud';
  }
  if (
    /^AC[a-zA-Z0-9]{32}$/.test(cfg.twilioAccountSid) &&
    cfg.twilioAuthToken &&
    cfg.twilioWhatsappFrom
  ) {
    return 'twilio_whatsapp';
  }
  return null;
}

function resolveAuthoritativeOrigin(req: Request): string {
  const envOrigin = readServerConfigVar('APP_URL');
  if (envOrigin) {
    return sanitizeAppOrigin(envOrigin);
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (forwardedHost) {
    const proto = forwardedProto || (forwardedHost.startsWith('localhost') ? 'http' : 'https');
    return sanitizeAppOrigin(`${proto}://${forwardedHost}`);
  }
  return sanitizeAppOrigin(DEFAULT_WHATSAPP_ENV_PLACEHOLDERS.APP_URL);
}

async function sendViaWhatsAppCloudApi(params: {
  toPhoneE164: string;
  bodyText: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const { metaAccessToken: accessToken, metaPhoneNumberId: phoneNumberId } =
    getWhatsAppGatewayConfig();
  if (!accessToken || !phoneNumberId || !/^\d{5,32}$/.test(phoneNumberId)) {
    return { ok: false, error: 'WhatsApp Cloud API credentials are not configured.' };
  }

  const endpoint = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
  const toDigits = params.toPhoneE164.replace(/^\+/, '');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'text',
      text: {
        preview_url: true,
        body: params.bodyText,
      },
    }),
  });

  if (!res.ok) {
    return { ok: false, error: `WhatsApp Cloud API HTTP ${res.status}` };
  }
  const json = (await res.json()) as { messages?: Array<{ id?: string }> };
  return { ok: true, messageId: json.messages?.[0]?.id };
}

async function sendViaTwilioWhatsAppApi(params: {
  toPhoneE164: string;
  bodyText: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const {
    twilioAccountSid: accountSid,
    twilioAuthToken: authToken,
    twilioWhatsappFrom: fromRaw,
  } = getWhatsAppGatewayConfig();
  if (!accountSid || !authToken || !fromRaw || !/^AC[a-zA-Z0-9]{32}$/.test(accountSid)) {
    return { ok: false, error: 'Twilio WhatsApp credentials are not configured.' };
  }

  const fromAddr = fromRaw.startsWith('whatsapp:') ? fromRaw : `whatsapp:${fromRaw}`;
  const toAddr = `whatsapp:${params.toPhoneE164}`;
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const form = new URLSearchParams({
    From: fromAddr,
    To: toAddr,
    Body: params.bodyText,
  });

  const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!res.ok) {
    return { ok: false, error: `Twilio WhatsApp HTTP ${res.status}` };
  }
  const json = (await res.json()) as { sid?: string };
  return { ok: true, messageId: json.sid };
}

async function dispatchSingleWhatsAppMessage(params: {
  gateway: ConfiguredGateway;
  toPhoneE164: string;
  bodyText: string;
}): Promise<{
  channel: LeadAlertChannel;
  deliveryStatus: 'sent' | 'queued' | 'failed';
  providerMessageId?: string;
  errorReason?: string;
}> {
  if (params.gateway === 'whatsapp_cloud') {
    const res = await sendViaWhatsAppCloudApi({
      toPhoneE164: params.toPhoneE164,
      bodyText: params.bodyText,
    });
    return {
      channel: 'whatsapp_cloud',
      deliveryStatus: res.ok ? 'sent' : 'failed',
      providerMessageId: res.messageId,
      errorReason: res.error,
    };
  }
  if (params.gateway === 'twilio_whatsapp') {
    const res = await sendViaTwilioWhatsAppApi({
      toPhoneE164: params.toPhoneE164,
      bodyText: params.bodyText,
    });
    return {
      channel: 'twilio_whatsapp',
      deliveryStatus: res.ok ? 'sent' : 'failed',
      providerMessageId: res.messageId,
      errorReason: res.error,
    };
  }
  return {
    channel: 'whatsapp_deeplink',
    deliveryStatus: 'queued',
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public read-only status endpoint (exposes zero secrets)
  app.get('/api/whatsapp/status', (_req: Request, res: Response) => {
    const gatewayProvider = detectConfiguredGateway();
    res.json({
      gatewayConfigured: gatewayProvider !== null,
      gatewayProvider,
    });
  });

  // Authenticated WhatsApp lead-alert dispatch triggered when a client posts a job
  app.post('/api/whatsapp/lead-alerts', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (isRateLimited(`lead_alert:${verifiedUser.uid}`, 8, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many lead alert dispatches. Please wait a few minutes.' });
      return;
    }

    const validation = validateLeadAlertDispatchPayload(req.body);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const payload = validation.data;
    const origin = resolveAuthoritativeOrigin(req);
    const quotePath = buildProviderJobQuotePath(payload.jobId, true);
    const quoteUrl = buildProviderJobQuoteUrl(origin, payload.jobId, true);
    const gateway = detectConfiguredGateway();

    const filteredRecipients = payload.recipients.filter((r) => r.providerId !== verifiedUser.uid);

    const results: LeadAlertRecipientResult[] = await Promise.all(
      filteredRecipients.map(async (recipient) => {
        const expressLane =
          recipient.expressLane ??
          (payload.urgency === 'urgent' && recipient.isAvailableNow === true);
        const messageText = buildWhatsAppLeadAlertMessage({
          providerName: recipient.providerName,
          jobRef: payload.jobRef,
          title: payload.title,
          category: payload.category,
          city: payload.city,
          neighborhood: payload.neighborhood,
          budgetMad: payload.budgetMad,
          urgency: payload.urgency,
          preferredDate: payload.preferredDate,
          preferredTimeSlot: payload.preferredTimeSlot,
          photoCount: payload.photoCount,
          quoteUrl,
          matchScope: recipient.matchScope,
          lang: recipient.languagePref || payload.lang || 'fr',
          expressLane,
        });

        const dispatchRes = await dispatchSingleWhatsAppMessage({
          gateway,
          toPhoneE164: recipient.phone,
          bodyText: messageText,
        });

        return {
          providerId: recipient.providerId,
          providerName: recipient.providerName,
          phoneMasked: maskMoroccanPhone(recipient.phone),
          matchScope: recipient.matchScope,
          ...(recipient.isAvailableNow !== undefined
            ? { isAvailableNow: recipient.isAvailableNow }
            : {}),
          ...(expressLane ? { expressLane: true } : {}),
          channel: dispatchRes.channel,
          deliveryStatus: dispatchRes.deliveryStatus,
          quotePath,
          quoteUrl,
          whatsappDeeplink: buildWhatsAppLeadAlertDeeplink(recipient.phone, messageText),
          messagePreview: messageText,
          ...(dispatchRes.providerMessageId
            ? { providerMessageId: dispatchRes.providerMessageId }
            : {}),
          ...(dispatchRes.errorReason ? { errorReason: dispatchRes.errorReason } : {}),
        };
      })
    );

    const availableNowMatches = results.filter((r) => r.isAvailableNow === true).length;
    const summary: LeadAlertDispatchSummary = {
      jobId: payload.jobId,
      jobRef: payload.jobRef,
      gatewayConfigured: gateway !== null,
      gatewayProvider: gateway,
      totalMatched: results.length,
      neighborhoodMatches: results.filter((r) => r.matchScope === 'neighborhood').length,
      availableNowMatches,
      expressLaneActive: payload.urgency === 'urgent' && availableNowMatches > 0,
      sentCount: results.filter((r) => r.deliveryStatus === 'sent').length,
      queuedCount: results.filter((r) => r.deliveryStatus === 'queued').length,
      results,
    };

    res.json(summary);
  });

  // Authenticated Maâlem self-test endpoint to preview/test their neighborhood WhatsApp alert
  app.post('/api/whatsapp/test-alert', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (isRateLimited(`test_alert:${verifiedUser.uid}`, 5, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many test alert requests. Please try again shortly.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const normalizedPhone = normalizeMoroccanPhone(typeof body.phone === 'string' ? body.phone : '');
    if (!/^\+212[5-7]\d{8}$/.test(normalizedPhone)) {
      res.status(400).json({ error: 'Invalid Moroccan WhatsApp number.' });
      return;
    }

    const category: ServiceCategory = SERVICE_CATEGORIES.includes(body.category as ServiceCategory)
      ? (body.category as ServiceCategory)
      : 'Plomberie';
    const city: MoroccanCity = MOROCCAN_CITIES.includes(body.city as MoroccanCity)
      ? (body.city as MoroccanCity)
      : 'Casablanca';
    const neighborhood =
      typeof body.neighborhood === 'string' && body.neighborhood.trim().length >= 2
        ? body.neighborhood.trim().slice(0, 80)
        : 'Maârif';
    const providerName =
      typeof body.providerName === 'string' && body.providerName.trim().length >= 2
        ? body.providerName.trim().slice(0, 80)
        : 'Maâlem';
    const lang: LanguageCode = body.lang === 'ar' ? 'ar' : 'fr';

    const origin = resolveAuthoritativeOrigin(req);
    const sampleJobId = 'job-test-preview';
    const quoteUrl = buildProviderJobQuoteUrl(origin, sampleJobId, true);
    const messagePreview = buildWhatsAppLeadAlertMessage({
      providerName,
      jobRef: 'JOB-TEST01',
      title:
        lang === 'ar'
          ? `طلب تجريبي — ${neighborhood}`
          : `Demande test — Intervention ${neighborhood}`,
      category,
      city,
      neighborhood,
      budgetMad: 350,
      urgency: 'urgent',
      preferredDate: getTodayIsoDate(),
      preferredTimeSlot: '09:00 - 12:00',
      photoCount: 2,
      quoteUrl,
      matchScope: 'neighborhood',
      lang,
    });

    const gateway = detectConfiguredGateway();
    const dispatchRes = await dispatchSingleWhatsAppMessage({
      gateway,
      toPhoneE164: normalizedPhone,
      bodyText: messagePreview,
    });

    res.json({
      gatewayConfigured: gateway !== null,
      gatewayProvider: gateway,
      channel: dispatchRes.channel,
      deliveryStatus: dispatchRes.deliveryStatus,
      quoteUrl,
      whatsappDeeplink: buildWhatsAppLeadAlertDeeplink(normalizedPhone, messagePreview),
      messagePreview,
      ...(dispatchRes.errorReason ? { errorReason: dispatchRes.errorReason } : {}),
    });
  });

  // ============================================================================
  // Lead Credit Monetization Engine API Routes (Atomic & Idempotent)
  // ============================================================================

  // 1. Atomic Maâlem Lead Unlock
  app.post('/api/leads/:leadId/unlock', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isRateLimited(`lead_unlock:${verifiedUser.uid}`, 20, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many unlock requests. Please try again shortly.' });
      return;
    }
    try {
      const store = new FirestoreRestWalletStore(new FirestoreRestClient(verifiedUser.idToken));
      const result = await unlockLeadTransaction(store, {
        leadId: String(req.params.leadId || ''),
        providerUid: verifiedUser.uid,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 2. Unlocked Maâlem Unreachable Phone Report (within 12h window)
  app.post('/api/leads/:leadId/flag-unreachable', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isRateLimited(`lead_flag:${verifiedUser.uid}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many flag requests. Please wait.' });
      return;
    }
    try {
      const store = new FirestoreRestWalletStore(new FirestoreRestClient(verifiedUser.idToken));
      const result = await flagLeadUnreachableTransaction(store, {
        leadId: String(req.params.leadId || ''),
        providerUid: verifiedUser.uid,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 3. Stage 1 Cash-Friendly Credit Top-Up Request (Virement / CashPlus / Wafacash)
  app.post('/api/wallet/topup-request', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isRateLimited(`topup_req:${verifiedUser.uid}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many top-up requests. Please wait.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const store = new FirestoreRestWalletStore(new FirestoreRestClient(verifiedUser.idToken));
      const created = await createTopupRequestTransaction(store, {
        uid: verifiedUser.uid,
        packId: String(body.packId || ''),
        method: String(body.method || ''),
        receiptUrl: typeof body.receiptUrl === 'string' ? body.receiptUrl : null,
        providerName: typeof body.providerName === 'string' ? body.providerName : undefined,
      });
      res.status(201).json(created);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 4. Admin Session Introspection (returns verified admin role)
  app.get('/api/admin/me', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops', 'finance']);
    if (!ctx) return;
    res.json({
      uid: ctx.actor.uid,
      email: ctx.actor.email,
      role: ctx.actor.role,
    });
  });

  // 5. Admin Executive Overview Metrics
  app.get('/api/admin/metrics/overview', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops', 'finance']);
    if (!ctx) return;
    const rawRange = String(req.query.range || '30d');
    const range: AdminTimeRange =
      rawRange === 'today' || rawRange === '7d' || rawRange === '30d' || rawRange === 'all'
        ? rawRange
        : '30d';
    try {
      const metrics = await fetchServerOverviewMetrics(ctx.client, range);
      res.json(metrics);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 6. Admin Approve CIN Verification (+3 Welcome Bonus + Audit Log)
  app.post('/api/admin/verifications/:uid/approve', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const result = await approveCinVerificationTransaction(ctx.store, {
        providerUid: String(req.params.uid || ''),
        actor: ctx.actor,
        ofpptVerified:
          typeof body.ofpptVerified === 'boolean' ? body.ofpptVerified : undefined,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 7. Admin Reject CIN Verification (structured reason + optional note + Audit Log)
  app.post('/api/admin/verifications/:uid/reject', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const result = await rejectCinVerificationTransaction(ctx.store, {
        providerUid: String(req.params.uid || ''),
        actor: ctx.actor,
        rejectionReason: String(body.rejectionReason || body.reason || ''),
        rejectionNote: typeof body.rejectionNote === 'string' ? body.rejectionNote : undefined,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 8. Admin Approve Top-Up Request (plural canonical + singular legacy alias)
  const handleApproveTopup = async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'finance']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const result = await approveTopupWithAudit(ctx.store, {
        reqId: String(req.params.reqId || ''),
        actor: ctx.actor,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  };
  app.post('/api/admin/topups/:reqId/approve', handleApproveTopup);
  app.post('/api/admin/topup/:reqId/approve', handleApproveTopup);

  // 9. Admin Reject Top-Up Request (plural canonical + singular legacy alias)
  const handleRejectTopup = async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'finance']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const result = await rejectTopupWithAudit(ctx.store, {
        reqId: String(req.params.reqId || ''),
        actor: ctx.actor,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  };
  app.post('/api/admin/topups/:reqId/reject', handleRejectTopup);
  app.post('/api/admin/topup/:reqId/reject', handleRejectTopup);

  // 10. Admin Trigger Lead Credit Refund (atomic + audited)
  app.post('/api/admin/leads/:leadId/refund', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops', 'finance']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const targetProviderUids = Array.isArray(body.targetProviderUids)
      ? body.targetProviderUids.filter((u): u is string => typeof u === 'string')
      : undefined;
    try {
      const result = await refundLeadWithAudit(ctx.store, {
        leadId: String(req.params.leadId || ''),
        actor: ctx.actor,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
        targetProviderUids,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 11. Admin Manual Wallet Credit Adjustment (mandatory reason + audited)
  app.post('/api/admin/wallets/:uid/adjust', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'finance']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const result = await adjustProviderWalletTransaction(ctx.store, {
        providerUid: String(req.params.uid || ''),
        delta: Number(body.delta ?? 0),
        reason: String(body.reason || ''),
        actor: ctx.actor,
        idempotencyKey:
          typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 12. Admin User / Maâlem Status Patch (Suspend/Reactivate, OFPPT Diploma, Pro Pass)
  app.patch('/api/admin/users/:uid/status', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops', 'finance']);
    if (!ctx) return;
    const body = (req.body || {}) as Record<string, unknown>;

    // Role-scoped mutation guard
    if (ctx.actor.role === 'finance' && (body.accountStatus !== undefined || body.ofpptVerified !== undefined)) {
      res.status(403).json({
        error: 'Finance role can only update Pro Pass status on users.',
        code: 'INSUFFICIENT_ADMIN_ROLE',
      });
      return;
    }
    if (ctx.actor.role === 'ops' && body.proPassEnabled !== undefined) {
      res.status(403).json({
        error: 'Ops role cannot mutate Pro Pass billing state.',
        code: 'INSUFFICIENT_ADMIN_ROLE',
      });
      return;
    }

    const patch: AdminUserStatusPatchPayload = {
      accountStatus:
        body.accountStatus === 'active' || body.accountStatus === 'suspended'
          ? body.accountStatus
          : undefined,
      suspensionReason:
        typeof body.suspensionReason === 'string' ? body.suspensionReason : undefined,
      ofpptVerified: typeof body.ofpptVerified === 'boolean' ? body.ofpptVerified : undefined,
      proPassEnabled: typeof body.proPassEnabled === 'boolean' ? body.proPassEnabled : undefined,
      proPassDays: typeof body.proPassDays === 'number' ? body.proPassDays : undefined,
      proPassBonusCredits:
        typeof body.proPassBonusCredits === 'number' ? body.proPassBonusCredits : undefined,
      reason: String(body.reason || 'Mise à jour statut utilisateur par administration'),
    };

    try {
      const result = await updateUserAdminStatusTransaction(ctx.store, {
        targetUid: String(req.params.uid || ''),
        patch,
        actor: ctx.actor,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 13. Super-Admin Platform Configuration Update (`system_config/{section}`)
  app.put('/api/admin/config/:section', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin']);
    if (!ctx) return;
    const section = String(req.params.section || '') as SystemConfigSectionId;
    const body = (req.body || {}) as Record<string, unknown>;
    const payload =
      body.data && typeof body.data === 'object'
        ? (body.data as Record<string, unknown>)
        : body;
    try {
      const result = await updateSystemConfigSectionTransaction(ctx.store, {
        section,
        payload,
        actor: ctx.actor,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 14. Admin Grant One-Time CIN Welcome Bonus (+3 credits)
  app.post('/api/admin/providers/:uid/welcome-bonus', async (req: Request, res: Response) => {
    const ctx = await requireAdminRequest(req, res, ['super_admin', 'ops', 'finance']);
    if (!ctx) return;
    try {
      const result = await grantWelcomeBonusTransaction(ctx.store, {
        providerUid: String(req.params.uid || ''),
        adminUid: ctx.actor.uid,
      });
      res.json(result);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(DIST_DIR, {
        index: false,
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        next();
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Moul L'Khedma] Server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VITEST !== 'true' && process.env.NODE_TEST_CONTEXT === undefined) {
  const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
  const thisPath = path.resolve(import.meta.filename);
  if (entryPath === thisPath) {
    void startServer();
  }
}
