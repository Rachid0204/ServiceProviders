import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import {
  buildLeadAlertDocId,
  buildProviderJobQuotePath,
  buildProviderJobQuoteUrl,
  buildWhatsAppLeadAlertDeeplink,
  buildWhatsAppLeadAlertMessage,
  sanitizeAppOrigin,
  type LeadAlertChannel,
  type LeadAlertDispatchSummary,
  type LeadAlertMatchScope,
  type LeadAlertRecipientResult,
} from './src/utils/whatsappLeadAlerts.ts';
import { evaluateProviderServiceZoneMatch } from './src/utils/serviceZones.ts';
import {
  MOROCCAN_CITIES,
  SERVICE_CATEGORIES,
  getTodayIsoDate,
  normalizeMoroccanPhone,
  type JobUrgency,
  type LanguageCode,
  type MoroccanCity,
  type ServiceCategory,
  type TimeSlot,
} from './src/utils/marketplace.ts';
import {
  FirestoreRestClient,
  FirestoreRestError,
  type FirestoreRestWriteOp,
} from './src/server/firestoreRestClient.ts';
import {
  FirestoreRestWalletStore,
  WalletEngineError,
  confirmLeadHireAndReviewTransaction,
  createCardCheckoutSessionRecord,
  createTopupRequestTransaction,
  flagLeadUnreachableTransaction,
  grantWelcomeBonusTransaction,
  resolveCardCheckoutPackAndRef,
  settleCardCheckoutWebhookTransaction,
  unlockLeadTransaction,
} from './src/server/walletEngine.ts';
import {
  parsePspWebhookEvent,
  resolvePaymentGatewayAdapter,
} from './src/server/paymentGateway.ts';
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
import {
  getServiceAccountAccessToken,
  isServiceAccountConfigured,
} from './src/server/googleServiceAccountAuth.ts';
import { checkFirestoreRateLimit } from './src/server/firestoreRateLimit.ts';
import {
  issuePhoneOtpChallenge,
  stampVerifiedPhoneCustomClaim,
  verifyPhoneOtpChallenge,
} from './src/server/phoneOtpEngine.ts';
import {
  injectOpenGraphMeta,
  isSocialCrawlerUserAgent,
  resolveCategoryOgMeta,
  resolveProviderOgMeta,
} from './src/server/ogMeta.ts';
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
  const candidates = [process.env.FIREBASE_PROJECT_ID, process.env.VITE_FIREBASE_PROJECT_ID];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && !trimmed.startsWith('YOUR_')) return trimmed;
  }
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

function resolveFirebaseWebApiKey(): string {
  const fromEnv =
    process.env.FIREBASE_WEB_API_KEY?.trim() || process.env.VITE_FIREBASE_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    if (parsed.apiKey) return parsed.apiKey;
  } catch {
    // fallback below
  }
  return '';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();
const FIREBASE_WEB_API_KEY = resolveFirebaseWebApiKey();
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
  authTime?: number;
  isAdminClaim: boolean;
  adminRoleClaim: AdminRole | null;
  phoneVerifiedE164?: string;
  idToken: string;
}

async function getServerServiceAccountFirestoreClient(): Promise<FirestoreRestClient | null> {
  try {
    const tokenRes = await getServiceAccountAccessToken();
    if (!tokenRes) return null;
    return new FirestoreRestClient(tokenRes.accessToken, {
      projectId: tokenRes.projectId || FIREBASE_PROJECT_ID,
    });
  } catch (err) {
    console.error('[server-auth] Failed to mint service account OAuth2 token:', err);
    return null;
  }
}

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
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
      phone_number?: string;
      phoneVerifiedE164?: string;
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
      authTime: typeof payload.auth_time === 'number' ? payload.auth_time : undefined,
      isAdminClaim: payload.admin === true,
      adminRoleClaim: normalizeAdminRole(payload.adminRole),
      phoneVerifiedE164:
        typeof payload.phoneVerifiedE164 === 'string' &&
        /^\+212[5-7][0-9]{8}$/.test(payload.phoneVerifiedE164)
          ? payload.phoneVerifiedE164
          : undefined,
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
  if (user.isAdminClaim || user.adminRoleClaim) {
    return user.adminRoleClaim || 'super_admin';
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
  try {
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
  } catch (err) {
    console.error('[admin-auth] Admin request verification failed:', err);
    res.status(503).json({
      error: 'Unable to verify admin session right now. Please try again.',
      code: 'ADMIN_AUTH_UNAVAILABLE',
    });
    return null;
  }
}

function sendWalletRouteError(res: Response, err: unknown): void {
  if (err instanceof WalletEngineError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof FirestoreRestError) {
    console.error(
      `[firestore-rest] ${err.message}`,
      err.body ? err.body.slice(0, 500) : ''
    );
    const status =
      err.status === 400
        ? 400
        : err.status === 403
          ? 403
          : err.status === 404
            ? 404
            : err.status === 409
              ? 409
              : err.status === 504
                ? 504
                : 500;
    const message =
      status === 403
        ? 'Action refusée par les règles de sécurité Firestore.'
        : status === 400
          ? 'Données du dossier incompatibles avec le schéma Firestore.'
          : status === 404
            ? 'Document introuvable dans Firestore.'
            : status === 409
              ? 'Conflit de transaction simultanée. Veuillez réessayer.'
              : status === 504
                ? 'Délai dépassé lors de la connexion à Firestore. Veuillez réessayer.'
                : 'Erreur de transaction base de données. Veuillez réessayer.';
    res.status(status).json({
      error: message,
      code: `FIRESTORE_${err.status}`,
    });
    return;
  }
  console.error('[wallet-route] Unexpected transaction error:', err);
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
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  let cachedProdHtml: string | null = null;
  const loadBaseIndexHtml = (): string => {
    if (IS_PROD && cachedProdHtml) return cachedProdHtml;
    const distIndex = path.join(DIST_DIR, 'index.html');
    const rootIndex = path.join(ROOT_DIR, 'index.html');
    const htmlPath = fs.existsSync(distIndex) ? distIndex : rootIndex;
    const html = fs.existsSync(htmlPath)
      ? fs.readFileSync(htmlPath, 'utf8')
      : '<!doctype html><html lang="fr" dir="ltr"><head><meta charset="UTF-8" /><title>Moul L\'Khedma</title></head><body><div id="root"></div></body></html>';
    if (IS_PROD) cachedProdHtml = html;
    return html;
  };

  const renderProviderOgHtml = async (req: Request, res: Response) => {
    const providerId = String(req.params.id || '').trim();
    const origin = resolveAuthoritativeOrigin(req);
    const meta = await resolveProviderOgMeta(providerId, origin);
    const html = injectOpenGraphMeta(loadBaseIndexHtml(), meta);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Vary', 'User-Agent');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
    res.status(200).send(html);
  };

  const renderCategoryOgHtml = (req: Request, res: Response, next: () => void) => {
    const categorySlug = String(req.params.categorySlug || '').trim();
    const origin = resolveAuthoritativeOrigin(req);
    const meta = resolveCategoryOgMeta(categorySlug, origin);
    if (!meta) {
      next();
      return;
    }
    const html = injectOpenGraphMeta(loadBaseIndexHtml(), meta);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Vary', 'User-Agent');
    res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=1800');
    res.status(200).send(html);
  };

  // Explicit Vercel / Edge OG preview routes (invoked by vercel.json crawler rewrites)
  app.get('/api/og/providers/:id', (req, res) => {
    void renderProviderOgHtml(req, res);
  });
  app.get('/api/og/services/:categorySlug', (req, res) => {
    renderCategoryOgHtml(req, res, () => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).send(loadBaseIndexHtml());
    });
  });

  // Dynamic OpenGraph link previews on canonical SPA URLs for WhatsApp / social crawlers
  app.get('/providers/:id', (req, res, next) => {
    if (!isSocialCrawlerUserAgent(req.get('user-agent'))) {
      next();
      return;
    }
    void renderProviderOgHtml(req, res);
  });
  app.get('/services/:categorySlug', (req, res, next) => {
    if (!isSocialCrawlerUserAgent(req.get('user-agent'))) {
      next();
      return;
    }
    renderCategoryOgHtml(req, res, next);
  });

  function resolvePhoneOtpSecret(): string {
    const raw = (process.env.PHONE_OTP_SECRET || process.env.WHATSAPP_OTP_SECRET || '').trim();
    if (raw.length >= 16) return raw;
    return '';
  }

  // Public read-only status endpoint (exposes zero secrets)
  app.get('/api/whatsapp/status', (_req: Request, res: Response) => {
    const gatewayProvider = detectConfiguredGateway();
    const otpSecret = resolvePhoneOtpSecret();
    res.json({
      gatewayConfigured: gatewayProvider !== null,
      gatewayProvider,
      serviceAccountConfigured: isServiceAccountConfigured(),
      phoneOtpReady: Boolean(
        isServiceAccountConfigured() && gatewayProvider !== null && otpSecret.length >= 16
      ),
    });
  });

  app.post('/api/auth/phone-otp/send', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    const serviceAccountClient = await getServerServiceAccountFirestoreClient();
    const persistentRl = await checkFirestoreRateLimit({
      client: serviceAccountClient,
      bucketKey: `phone_otp_send:${verifiedUser.uid}`,
      maxRequests: 6,
      windowMs: 15 * 60 * 1000,
    });
    if (
      persistentRl.limited ||
      isRateLimited(`phone_otp_send:${verifiedUser.uid}`, 6, 15 * 60 * 1000)
    ) {
      res.status(429).json({
        error: 'Trop de demandes de code OTP. Veuillez patienter.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const secret = resolvePhoneOtpSecret();
    const gateway = detectConfiguredGateway();
    if (!serviceAccountClient || !secret || !gateway) {
      res.status(503).json({
        error: 'WhatsApp Business OTP gateway is not configured.',
        code: 'OTP_GATEWAY_UNAVAILABLE',
      });
      return;
    }

    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const rawPhone = typeof body.phone === 'string' ? body.phone : '';
      const lang = body.lang === 'ar' ? 'ar' : 'fr';
      const store = new FirestoreRestWalletStore(serviceAccountClient);
      const challenge = await issuePhoneOtpChallenge(store, {
        uid: verifiedUser.uid,
        rawPhone,
        secret,
      });

      const bodyText =
        lang === 'ar'
          ? `[Moul L'Khedma] رمز التحقق الخاص بك هو: ${challenge.code} (صالح لمدة 10 دقائق)`
          : `[Moul L'Khedma] Votre code de vérification est : ${challenge.code} (valide 10 min)`;

      const delivery = await dispatchSingleWhatsAppMessage({
        gateway,
        toPhoneE164: challenge.phoneE164,
        bodyText,
      });
      if (delivery.deliveryStatus !== 'sent') {
        res.status(502).json({
          error: delivery.errorReason || 'Failed to deliver WhatsApp verification code.',
          code: 'OTP_DELIVERY_FAILED',
        });
        return;
      }

      res.json({
        sent: true,
        phoneE164: challenge.phoneE164,
        expiresInSec: challenge.expiresInSec,
        cooldownSec: challenge.cooldownSec,
      });
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  app.post('/api/auth/phone-otp/verify', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    const serviceAccountClient = await getServerServiceAccountFirestoreClient();
    const persistentRl = await checkFirestoreRateLimit({
      client: serviceAccountClient,
      bucketKey: `phone_otp_verify:${verifiedUser.uid}`,
      maxRequests: 12,
      windowMs: 15 * 60 * 1000,
    });
    if (
      persistentRl.limited ||
      isRateLimited(`phone_otp_verify:${verifiedUser.uid}`, 12, 15 * 60 * 1000)
    ) {
      res.status(429).json({
        error: 'Trop de tentatives de vérification. Réessayez plus tard.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const secret = resolvePhoneOtpSecret();
    if (!serviceAccountClient || !secret) {
      res.status(503).json({
        error: 'WhatsApp Business OTP service is not configured.',
        code: 'OTP_GATEWAY_UNAVAILABLE',
      });
      return;
    }

    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const rawPhone = typeof body.phone === 'string' ? body.phone : '';
      const code = typeof body.code === 'string' ? body.code : '';
      const store = new FirestoreRestWalletStore(serviceAccountClient);
      const verified = await verifyPhoneOtpChallenge(store, {
        uid: verifiedUser.uid,
        rawPhone,
        code,
        secret,
      });

      const tokenRes = await getServiceAccountAccessToken();
      if (!tokenRes) {
        res.status(503).json({
          error: 'Service account credentials unavailable.',
          code: 'OTP_GATEWAY_UNAVAILABLE',
        });
        return;
      }

      await stampVerifiedPhoneCustomClaim({
        projectId: tokenRes.projectId || FIREBASE_PROJECT_ID,
        accessToken: tokenRes.accessToken,
        uid: verifiedUser.uid,
        phoneE164: verified.phoneE164,
      });

      res.json({
        verified: true,
        phoneE164: verified.phoneE164,
      });
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // Authenticated WhatsApp lead-alert dispatch triggered when a client posts a job.
  // Strictly ignores any client-supplied `recipients` array: verifies job ownership in Firestore
  // and queries matching opted-in providers directly from Firestore on the server.
  app.post('/api/whatsapp/lead-alerts', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const serviceAccountClient = await getServerServiceAccountFirestoreClient();
    const persistentRl = await checkFirestoreRateLimit({
      client: serviceAccountClient,
      bucketKey: `lead_alert:${verifiedUser.uid}`,
      maxRequests: 8,
      windowMs: 10 * 60 * 1000,
    });
    if (persistentRl.limited || isRateLimited(`lead_alert:${verifiedUser.uid}`, 8, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many lead alert dispatches. Please wait a few minutes.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid jobId.' });
      return;
    }
    const lang: LanguageCode = body.lang === 'ar' ? 'ar' : 'fr';

    const restClient = new FirestoreRestClient(verifiedUser.idToken);
    let jobData: Record<string, unknown> | null = null;
    try {
      const jobDoc = await restClient.getDocument(`jobPosts/${jobId}`);
      if (!jobDoc.exists || !jobDoc.data) {
        res.status(404).json({ error: 'Job post not found.', code: 'JOB_NOT_FOUND' });
        return;
      }
      jobData = jobDoc.data;
    } catch (err) {
      sendWalletRouteError(res, err);
      return;
    }

    if (String(jobData.clientId || '') !== verifiedUser.uid) {
      res.status(403).json({
        error: 'Only the client who posted this job can dispatch lead alerts.',
        code: 'FORBIDDEN',
      });
      return;
    }

    const jobRef = String(jobData.jobRef || 'JOB').slice(0, 32);
    const title = String(jobData.title || '').slice(0, 120);
    const category: ServiceCategory = SERVICE_CATEGORIES.includes(
      jobData.category as ServiceCategory
    )
      ? (jobData.category as ServiceCategory)
      : 'Plomberie';
    const city: MoroccanCity = MOROCCAN_CITIES.includes(jobData.city as MoroccanCity)
      ? (jobData.city as MoroccanCity)
      : 'Casablanca';
    const neighborhood = String(jobData.neighborhood || 'Centre').slice(0, 80);
    const budgetMad = Math.max(50, Math.min(100000, Math.round(Number(jobData.budgetMad || 150))));
    const urgency: JobUrgency =
      jobData.urgency === 'urgent' ||
      jobData.urgency === 'this_week' ||
      jobData.urgency === 'flexible'
        ? (jobData.urgency as JobUrgency)
        : 'urgent';
    const preferredDate = String(jobData.preferredDate || getTodayIsoDate()).slice(0, 16);
    const preferredTimeSlot: TimeSlot =
      jobData.preferredTimeSlot === '14:00 - 17:00' || jobData.preferredTimeSlot === '18:00 - 20:00'
        ? (jobData.preferredTimeSlot as TimeSlot)
        : '09:00 - 12:00';
    const photoCount = Array.isArray(jobData.problemPhotoUrls)
      ? Math.min(3, jobData.problemPhotoUrls.length)
      : jobData.problemPhotoUrl
      ? 1
      : 0;

    let providerDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
    try {
      providerDocs = await restClient.runQuery(
        'providers',
        [
          { field: 'category', value: category },
          { field: 'location.city', value: city },
          { field: 'cinStatus', value: 'verified' },
        ],
        30
      );
      if (providerDocs.length === 0) {
        providerDocs = await restClient.runQuery(
          'providers',
          [
            { field: 'category', value: category },
            { field: 'location.city', value: city },
            { field: 'verifiedBadge', value: true },
          ],
          30
        );
      }
    } catch (err) {
      sendWalletRouteError(res, err);
      return;
    }

    const isUrgentSos = urgency === 'urgent';
    type ServerMatchedProvider = {
      providerId: string;
      providerName: string;
      phoneMasked: string;
      matchScope: LeadAlertMatchScope;
      isAvailableNow: boolean;
      expressLane: boolean;
      verifiedBadge: boolean;
      ratingAvg: number;
      zoneRank: number;
      distanceKm: number | null;
    };

    const matched: ServerMatchedProvider[] = [];
    for (const docItem of providerDocs) {
      const p = docItem.data;
      const providerUid = String(p.uid || docItem.id || '').trim();
      if (!providerUid || providerUid === verifiedUser.uid) continue;
      if (p.whatsappAlertsOptIn === false) continue;
      if (p.cinStatus && p.cinStatus !== 'verified') continue;
      if (p.category !== category) continue;

      const loc =
        p.location && typeof p.location === 'object'
          ? (p.location as Record<string, unknown>)
          : null;
      if (!loc || loc.city !== city) continue;

      const isAvailableNow = Boolean(p.isAvailableNow);
      const serviceNeighborhoods = Array.isArray(p.serviceNeighborhoods)
        ? p.serviceNeighborhoods.filter((n): n is string => typeof n === 'string')
        : undefined;
      const serviceRadiusKm =
        typeof p.serviceRadiusKm === 'number' ? p.serviceRadiusKm : undefined;

      const zoneCheck = evaluateProviderServiceZoneMatch(
        {
          location: {
            city,
            quartier: String(loc.quartier || ''),
            lat: typeof loc.lat === 'number' ? loc.lat : 0,
            lng: typeof loc.lng === 'number' ? loc.lng : 0,
          },
          serviceNeighborhoods,
          serviceRadiusKm,
        },
        city,
        neighborhood
      );
      const eligibleViaSosCityExpress = isUrgentSos && isAvailableNow;
      if (!zoneCheck.matches && !eligibleViaSosCityExpress) continue;

      const effectiveReason = zoneCheck.matches ? zoneCheck.reason : 'city_fallback';
      const matchScope: LeadAlertMatchScope =
        effectiveReason === 'city_fallback' ? 'city' : 'neighborhood';
      const zoneRank =
        effectiveReason === 'selected_neighborhood' || effectiveReason === 'primary_neighborhood'
          ? 0
          : effectiveReason === 'within_radius'
          ? 1
          : 2;

      const phoneMasked =
        typeof p.phoneMasked === 'string' && p.phoneMasked.trim()
          ? p.phoneMasked.trim().slice(0, 32)
          : '+212 6•• ••• •••';

      matched.push({
        providerId: providerUid,
        providerName: String(p.fullNameFr || p.fullNameAr || 'Maâlem').trim().slice(0, 80),
        phoneMasked,
        matchScope,
        isAvailableNow,
        expressLane: isUrgentSos && isAvailableNow,
        verifiedBadge: Boolean(p.verifiedBadge || p.cinStatus === 'verified'),
        ratingAvg: Number(p.ratingAvg || 0),
        zoneRank,
        distanceKm: zoneCheck.matches ? zoneCheck.distanceKm : null,
      });
    }

    matched.sort((a, b) => {
      if (isUrgentSos && a.isAvailableNow !== b.isAvailableNow) {
        return a.isAvailableNow ? -1 : 1;
      }
      if (a.zoneRank !== b.zoneRank) return a.zoneRank - b.zoneRank;
      if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.verifiedBadge !== b.verifiedBadge) return a.verifiedBadge ? -1 : 1;
      if (a.isAvailableNow !== b.isAvailableNow) return a.isAvailableNow ? -1 : 1;
      return b.ratingAvg - a.ratingAvg;
    });

    const selectedRecipients = matched.slice(0, 10);
    const origin = resolveAuthoritativeOrigin(req);
    const quotePath = buildProviderJobQuotePath(jobId, true);
    const quoteUrl = buildProviderJobQuoteUrl(origin, jobId, true);
    const gateway = detectConfiguredGateway();

    // Provider private phones are isolated in /providers/{uid}/private/profile;
    // when FIREBASE_SERVICE_ACCOUNT_JSON is configured, read private phones strictly on the
    // server and dispatch live Meta Cloud / Twilio WhatsApp alerts without leaking phones to clients.
    const results: LeadAlertRecipientResult[] = await Promise.all(
      selectedRecipients.map(async (recipient) => {
        const messageText = buildWhatsAppLeadAlertMessage({
          providerName: recipient.providerName,
          jobRef,
          title,
          category,
          city,
          neighborhood,
          budgetMad,
          urgency,
          preferredDate,
          preferredTimeSlot,
          photoCount,
          quoteUrl,
          matchScope: recipient.matchScope,
          lang,
          expressLane: recipient.expressLane,
        });

        let channel: LeadAlertChannel = 'whatsapp_deeplink';
        let deliveryStatus: LeadAlertRecipientResult['deliveryStatus'] = 'queued';
        let providerMessageId: string | undefined;
        let errorReason: string | undefined;

        if (serviceAccountClient && gateway) {
          try {
            const [privateSnap, userSnap] = await Promise.all([
              serviceAccountClient.getDocument(
                `providers/${recipient.providerId}/private/profile`
              ),
              serviceAccountClient.getDocument(`users/${recipient.providerId}`),
            ]);
            const rawPhone =
              (typeof privateSnap.data?.phone === 'string' && privateSnap.data.phone) ||
              (typeof userSnap.data?.phone === 'string' && userSnap.data.phone) ||
              '';
            const normalizedPhone = normalizeMoroccanPhone(rawPhone);
            if (/^\+212[5-7]\d{8}$/.test(normalizedPhone)) {
              const dispatchRes = await dispatchSingleWhatsAppMessage({
                gateway,
                toPhoneE164: normalizedPhone,
                bodyText: messageText,
              });
              channel = dispatchRes.channel;
              deliveryStatus = dispatchRes.deliveryStatus;
              providerMessageId = dispatchRes.providerMessageId;
              errorReason = dispatchRes.errorReason;
            }
          } catch (dispatchErr) {
            channel = gateway;
            deliveryStatus = 'failed';
            errorReason =
              dispatchErr instanceof Error
                ? dispatchErr.message.slice(0, 160)
                : 'dispatch_error';
          }
        }

        return {
          providerId: recipient.providerId,
          providerName: recipient.providerName,
          phoneMasked: recipient.phoneMasked,
          matchScope: recipient.matchScope,
          isAvailableNow: recipient.isAvailableNow,
          ...(recipient.expressLane ? { expressLane: true } : {}),
          channel,
          deliveryStatus,
          ...(providerMessageId ? { providerMessageId } : {}),
          ...(errorReason ? { errorReason } : {}),
          quotePath,
          quoteUrl,
          whatsappDeeplink: '',
          messagePreview: messageText,
        };
      })
    );

    // Persist deterministic /leadAlerts/{jobId}_{providerId} and in-app /notifications records from the backend
    if (results.length > 0) {
      const writeOps: FirestoreRestWriteOp[] = [];
      for (const r of results) {
        const alertId = buildLeadAlertDocId(jobId, r.providerId);
        writeOps.push({
          docPath: `leadAlerts/${alertId}`,
          data: {
            jobId,
            jobRef,
            clientId: verifiedUser.uid,
            providerId: r.providerId,
            providerName: r.providerName.slice(0, 80),
            providerPhoneMasked: (r.phoneMasked || '+212 6•• ••• •••').slice(0, 32),
            category,
            city,
            neighborhood,
            jobTitle: title,
            budgetMad,
            urgency,
            preferredDate,
            preferredTimeSlot,
            photoCount,
            matchScope: r.matchScope,
            channel: r.channel,
            deliveryStatus: r.deliveryStatus,
            quotePath: r.quotePath,
          },
          serverTimestampFields: ['createdAt', 'updatedAt'],
        });

        const scopeFr = r.matchScope === 'neighborhood' ? 'dans votre quartier' : 'dans votre ville';
        const scopeAr = r.matchScope === 'neighborhood' ? 'في حيك' : 'في مدينتك';
        const isSosPriority = urgency === 'urgent' && r.expressLane === true;
        const notifId = `lead_${jobId.slice(0, 48)}_${r.providerId.slice(0, 48)}`;
        const titleFr = (
          isSosPriority
            ? `⚡ SOS Dépannage · ${category} ${scopeFr}`
            : `Nouveau besoin ${category} ${scopeFr}`
        ).slice(0, 120);
        const titleAr = (
          isSosPriority
            ? `⚡ تدخل استعجالي (24 ساعة) ${scopeAr} (${jobRef})`
            : `طلب خدمة جديد ${scopeAr} (${jobRef})`
        ).slice(0, 120);
        const bodyFr = `${title} · ${city} (${neighborhood}) · Budget ${budgetMad} DH. Cliquez pour envoyer votre devis.`.slice(
          0,
          300
        );
        const bodyAr = `${title} · ${neighborhood} · الميزانية ${budgetMad} د.م. اضغط لإرسال عرض الثمن مباشرة.`.slice(
          0,
          300
        );

        writeOps.push({
          docPath: `notifications/${notifId}`,
          data: {
            userId: r.providerId,
            actorId: verifiedUser.uid,
            type: 'lead_alert',
            jobId,
            titleFr,
            titleAr,
            bodyFr,
            bodyAr,
            linkPath: r.quotePath.startsWith('/') ? r.quotePath : '/provider/jobs',
            isRead: false,
          },
          serverTimestampFields: ['createdAt'],
        });
      }

      try {
        await restClient.commitTransaction(undefined, writeOps);
      } catch (persistErr) {
        console.error('[lead-alerts] server-side alert persistence error:', persistErr);
      }
    }

    const availableNowMatches = results.filter((r) => r.isAvailableNow === true).length;
    const summary: LeadAlertDispatchSummary = {
      jobId,
      jobRef,
      gatewayConfigured: gateway !== null,
      gatewayProvider: gateway,
      totalMatched: results.length,
      neighborhoodMatches: results.filter((r) => r.matchScope === 'neighborhood').length,
      availableNowMatches,
      expressLaneActive: urgency === 'urgent' && availableNowMatches > 0,
      sentCount: results.filter((r) => r.deliveryStatus === 'sent').length,
      queuedCount: results.filter((r) => r.deliveryStatus === 'queued').length,
      results,
    };

    res.json(summary);
  });

  // Authenticated Maâlem self-test endpoint to preview/test their neighborhood WhatsApp alert.
  // Strictly ignores req.body.phone; reads the provider's verified phone from
  // providers/{uid}/private/profile (fallback users/{uid}) and enforces 3 req/hour rate limit.
  app.post('/api/whatsapp/test-alert', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const serviceAccountClient = await getServerServiceAccountFirestoreClient();
    const persistentRl = await checkFirestoreRateLimit({
      client: serviceAccountClient,
      bucketKey: `test_alert:${verifiedUser.uid}`,
      maxRequests: 3,
      windowMs: 60 * 60 * 1000,
    });
    if (persistentRl.limited || isRateLimited(`test_alert:${verifiedUser.uid}`, 3, 60 * 60 * 1000)) {
      res.status(429).json({
        error: 'Rate limit exceeded: maximum 3 WhatsApp test alerts per hour.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const restClient = new FirestoreRestClient(verifiedUser.idToken);
    let rawServerPhone = '';
    let providerData: Record<string, unknown> | null = null;
    try {
      const [privateSnap, providerSnap, userSnap] = await Promise.all([
        restClient.getDocument(`providers/${verifiedUser.uid}/private/profile`),
        restClient.getDocument(`providers/${verifiedUser.uid}`),
        restClient.getDocument(`users/${verifiedUser.uid}`),
      ]);
      if (!providerSnap.exists) {
        res.status(403).json({
          error: 'Registered provider profile required to send a test alert.',
          code: 'PROVIDER_REQUIRED',
        });
        return;
      }
      providerData = providerSnap.data;
      rawServerPhone =
        (typeof privateSnap.data?.phone === 'string' && privateSnap.data.phone) ||
        (typeof userSnap.data?.phone === 'string' && userSnap.data.phone) ||
        '';
    } catch (err) {
      sendWalletRouteError(res, err);
      return;
    }

    const normalizedPhone = normalizeMoroccanPhone(rawServerPhone);
    if (!/^\+212[5-7]\d{8}$/.test(normalizedPhone)) {
      res.status(400).json({
        error: 'No valid Moroccan phone number is saved on your provider profile.',
        code: 'PROVIDER_PHONE_MISSING',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const lang: LanguageCode = body.lang === 'ar' ? 'ar' : 'fr';
    const loc =
      providerData?.location && typeof providerData.location === 'object'
        ? (providerData.location as Record<string, unknown>)
        : null;
    const category: ServiceCategory = SERVICE_CATEGORIES.includes(
      providerData?.category as ServiceCategory
    )
      ? (providerData?.category as ServiceCategory)
      : 'Plomberie';
    const city: MoroccanCity = MOROCCAN_CITIES.includes(loc?.city as MoroccanCity)
      ? (loc?.city as MoroccanCity)
      : 'Casablanca';
    const neighborhood =
      typeof loc?.quartier === 'string' && loc.quartier.trim().length >= 2
        ? loc.quartier.trim().slice(0, 80)
        : 'Maârif';
    const providerName = String(
      (lang === 'ar' ? providerData?.fullNameAr : providerData?.fullNameFr) ||
        providerData?.fullNameFr ||
        'Maâlem'
    )
      .trim()
      .slice(0, 80);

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
  // Law 09-08 Account Erasure Endpoint (Right to Deletion)
  // Deletes user/provider/KYC Firestore records before removing Firebase Auth account
  // ============================================================================
  app.post('/api/account/delete', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }

    if (isRateLimited(`account_delete:${verifiedUser.uid}`, 5, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many account deletion requests. Please wait a moment.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    // Require recent login (within 5 minutes) BEFORE erasing Firestore documents
    // so we never partially wipe a profile when Firebase Auth deletion will reject.
    const nowSec = Math.floor(Date.now() / 1000);
    if (verifiedUser.authTime && nowSec - verifiedUser.authTime > 270) {
      res.status(401).json({
        error: 'Recent login required before deleting your account.',
        code: 'auth/requires-recent-login',
      });
      return;
    }

    const uid = verifiedUser.uid;
    const restClient = new FirestoreRestClient(verifiedUser.idToken);
    const deletedDocs: string[] = [];

    const pathsToDelete = [
      `providers/${uid}/private/profile`,
      `providerDocuments/${uid}`,
      `providerAvailability/${uid}`,
      `notificationPreferences/${uid}`,
      `providers/${uid}`,
      `users/${uid}`,
    ];

    try {
      for (const docPath of pathsToDelete) {
        const existed = await restClient.deleteDocument(docPath);
        if (existed) deletedDocs.push(docPath);
      }
    } catch (err) {
      sendWalletRouteError(res, err);
      return;
    }

    let authDeleted = false;
    if (FIREBASE_WEB_API_KEY) {
      try {
        const idpRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: verifiedUser.idToken }),
          }
        );
        if (idpRes.ok) {
          authDeleted = true;
        } else {
          const errJson = (await idpRes.json().catch(() => ({}))) as {
            error?: { message?: string };
          };
          const errMsg = errJson.error?.message || '';
          if (errMsg.includes('CREDENTIAL_TOO_OLD_LOGIN_AGAIN')) {
            res.status(401).json({
              error: 'Recent login required before deleting your account.',
              code: 'auth/requires-recent-login',
              deletedDocs,
            });
            return;
          }
        }
      } catch {
        // Client SDK fallback can complete Auth deletion if Identity Toolkit is unreachable
      }
    }

    res.json({
      ok: true,
      uid,
      deletedDocs,
      authDeleted,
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

  // 2b. Atomic Client Post-Lead Completion Confirmation & Verified Review (Closes WhatsApp Escape Loop)
  app.post('/api/leads/:leadId/confirm-completion', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isRateLimited(`lead_review:${verifiedUser.uid}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many review submissions. Please wait.' });
      return;
    }
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const providerUid = typeof body.providerUid === 'string' ? body.providerUid : '';
      const rating = Number(body.rating);
      const comment = typeof body.comment === 'string' ? body.comment : undefined;
      const rawFinalPrice =
        body.finalPriceMad !== undefined && body.finalPriceMad !== null && body.finalPriceMad !== ''
          ? Number(body.finalPriceMad)
          : undefined;
      const store = new FirestoreRestWalletStore(new FirestoreRestClient(verifiedUser.idToken));
      const result = await confirmLeadHireAndReviewTransaction(store, {
        leadId: String(req.params.leadId || ''),
        clientUid: verifiedUser.uid,
        providerUid,
        rating,
        comment,
        finalPriceMad:
          typeof rawFinalPrice === 'number' && Number.isFinite(rawFinalPrice)
            ? rawFinalPrice
            : undefined,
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

      const slaGateway = detectConfiguredGateway();
      const financePhone = normalizeMoroccanPhone(process.env.FINANCE_ALERT_WHATSAPP_TO || '');
      if (slaGateway && /^\+212[5-7][0-9]{8}$/.test(financePhone)) {
        const alertBody = `[Moul L'Khedma Finance] Nouveau rechargement #${created.artisanRefCode} (${created.method.toUpperCase()} — ${created.amountMAD} MAD / +${created.creditsToGrant} crédits). SLA < 15 min.`;
        void dispatchSingleWhatsAppMessage({
          gateway: slaGateway,
          toPhoneE164: financePhone,
          bodyText: alertBody,
        }).catch(() => undefined);
      }

      res.status(201).json(created);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  // 3b. Moroccan Card PSP Gateway Status, Hosted Checkout Session & Signed Webhook
  app.get('/api/wallet/gateway-status', (_req: Request, res: Response) => {
    const adapter = resolvePaymentGatewayAdapter();
    res.json({
      enabled: adapter.isEnabled,
      provider: adapter.providerName,
    });
  });

  app.post('/api/wallet/card-checkout', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isRateLimited(`card_checkout:${verifiedUser.uid}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many card checkout requests. Please wait.' });
      return;
    }

    const adapter = resolvePaymentGatewayAdapter();
    const serviceAccountClient = await getServerServiceAccountFirestoreClient();
    if (!adapter.isEnabled || !serviceAccountClient) {
      res.status(503).json({
        error: 'Automated card gateway is not configured.',
        code: 'CARD_GATEWAY_UNAVAILABLE',
      });
      return;
    }

    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const packId = String(body.packId || '');
      const store = new FirestoreRestWalletStore(serviceAccountClient);
      const packInfo = await resolveCardCheckoutPackAndRef(store, {
        uid: verifiedUser.uid,
        packId,
      });

      const safeOrigin =
        typeof body.origin === 'string' && body.origin.trim()
          ? sanitizeAppOrigin(body.origin)
          : resolveAuthoritativeOrigin(req);
      const returnUrl = `${safeOrigin}/dashboard/provider?tab=wallet&topup=paid`;
      const cancelUrl = `${safeOrigin}/dashboard/provider?tab=wallet&topup=cancelled`;

      const session = await adapter.createCheckoutSession({
        uid: verifiedUser.uid,
        artisanRefCode: packInfo.artisanRefCode,
        packId: packInfo.packId,
        amountMAD: packInfo.amountMAD,
        creditsToGrant: packInfo.creditsToGrant,
        returnUrl,
        cancelUrl,
        idempotencyKey: `${verifiedUser.uid}_${packInfo.packId}_${Date.now()}`,
      });

      await createCardCheckoutSessionRecord(store, {
        sessionId: session.sessionId,
        uid: verifiedUser.uid,
        artisanRefCode: packInfo.artisanRefCode,
        packId: packInfo.packId,
        amountMAD: packInfo.amountMAD,
        creditsToGrant: packInfo.creditsToGrant,
        provider: session.provider,
      });

      res.status(201).json(session);
    } catch (err) {
      sendWalletRouteError(res, err);
    }
  });

  app.post('/api/webhooks/psp', async (req: Request, res: Response) => {
    const rawBody = (req as Request & { rawBody?: string }).rawBody || '';
    const signatureHeader = String(req.headers['x-psp-signature'] || '');
    const adapter = resolvePaymentGatewayAdapter();

    if (!adapter.isEnabled) {
      res.status(503).json({
        error: 'Automated card gateway is not configured.',
        code: 'CARD_GATEWAY_UNAVAILABLE',
      });
      return;
    }

    if (!adapter.verifyWebhookSignature(rawBody, signatureHeader)) {
      res.status(401).json({
        error: 'Invalid PSP webhook signature.',
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
      return;
    }

    const parsedEvent = parsePspWebhookEvent(rawBody);
    if (!parsedEvent) {
      res.status(400).json({
        error: 'Invalid PSP webhook payload.',
        code: 'INVALID_WEBHOOK_PAYLOAD',
      });
      return;
    }

    const serviceAccountClient = await getServerServiceAccountFirestoreClient();
    if (!serviceAccountClient) {
      res.status(503).json({
        error: 'Service account credentials unavailable.',
        code: 'SERVICE_UNAVAILABLE',
      });
      return;
    }

    try {
      const store = new FirestoreRestWalletStore(serviceAccountClient);
      const result = await settleCardCheckoutWebhookTransaction(store, {
        sessionId: parsedEvent.sessionId,
        uid: parsedEvent.uid,
        amountMAD: parsedEvent.amountMAD,
        status: parsedEvent.status,
        providerRef: parsedEvent.providerRef,
      });
      res.json(result);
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

  // Unmatched /api/* routes always return 404 JSON (never fall through to Vite/SPA index.html)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint API introuvable.',
      code: 'API_NOT_FOUND',
    });
  });

  // Final JSON error handler for /api/* so Express never leaks HTML error pages to API clients
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    console.error('[api-error]', err);
    if (res.headersSent) return;
    res.status(500).json({
      error: 'Erreur serveur lors de l’opération demandée.',
      code: 'API_INTERNAL_ERROR',
    });
  });

  return app;
}

export const app = createApp();
export default app;

async function startServer() {
  const localApp = createApp();
  const httpServer = http.createServer(localApp);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    localApp.use(vite.middlewares);
  } else {
    localApp.use(
      express.static(DIST_DIR, {
        index: false,
        maxAge: '1y',
        immutable: true,
        setHeaders: (res, filePath) => {
          const baseName = path.basename(filePath);
          if (
            baseName === 'sw.js' ||
            baseName === 'registerSW.js' ||
            baseName === 'manifest.json'
          ) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
          if (baseName === 'manifest.json') {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    localApp.use((req, res, next) => {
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Moul L'Khedma] Server listening on http://0.0.0.0:${PORT}`);
  });
}

if (
  process.env.VERCEL !== '1' &&
  process.env.VITEST !== 'true' &&
  process.env.NODE_TEST_CONTEXT === undefined
) {
  const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
  const thisPath = path.resolve(import.meta.filename);
  if (entryPath === thisPath) {
    void startServer();
  }
}
