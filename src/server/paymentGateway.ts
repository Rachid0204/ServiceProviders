import crypto from 'node:crypto';
import { StubPaymentGatewayAdapter } from '../config/pricing.ts';
import type {
  PaymentGatewayAdapter,
  PaymentGatewayCheckoutRequest,
  PaymentGatewayCheckoutSession,
  TopupPackId,
} from '../types/wallet.ts';

export type SupportedMoroccanPspProvider = 'payzone' | 'youcan_pay' | 'charipay' | 'cmi';

export interface HostedPspAdapterOptions {
  providerName: SupportedMoroccanPspProvider;
  checkoutBaseUrl: string;
  webhookSecret: string;
  sessionTtlMs?: number;
}

export interface ParsedPspWebhookEvent {
  sessionId: string;
  uid: string;
  packId: TopupPackId;
  amountMAD: number;
  creditsToGrant?: number;
  providerRef?: string;
  status: 'paid' | 'failed' | 'cancelled';
}

const VALID_PSP_PROVIDERS = new Set<SupportedMoroccanPspProvider>([
  'payzone',
  'youcan_pay',
  'charipay',
  'cmi',
]);

function timingSafeHexEqual(expectedHex: string, providedRaw: string): boolean {
  const clean = (providedRaw || '').trim().replace(/^sha256=/i, '');
  if (!expectedHex || !clean || expectedHex.length !== clean.length) return false;
  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(clean, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export class HostedMoroccanPspAdapter implements PaymentGatewayAdapter {
  readonly providerName: SupportedMoroccanPspProvider;
  readonly isEnabled = true;
  private readonly checkoutBaseUrl: string;
  private readonly webhookSecret: string;
  private readonly sessionTtlMs: number;

  constructor(options: HostedPspAdapterOptions) {
    if (!VALID_PSP_PROVIDERS.has(options.providerName)) {
      throw new Error(`Unsupported PSP provider: ${options.providerName}`);
    }
    const base = (options.checkoutBaseUrl || '').trim();
    if (!base.startsWith('https://')) {
      throw new Error('PSP_CHECKOUT_BASE_URL must use https://');
    }
    const secret = (options.webhookSecret || '').trim();
    if (secret.length < 16) {
      throw new Error('PSP_WEBHOOK_SECRET must be at least 16 characters');
    }
    this.providerName = options.providerName;
    this.checkoutBaseUrl = base;
    this.webhookSecret = secret;
    this.sessionTtlMs = options.sessionTtlMs ?? 30 * 60 * 1000;
  }

  async createCheckoutSession(
    req: PaymentGatewayCheckoutRequest
  ): Promise<PaymentGatewayCheckoutSession> {
    const sessionId = `psp_${crypto.randomBytes(12).toString('hex')}`;
    const expiresAtIso = new Date(Date.now() + this.sessionTtlMs).toISOString();
    const canonical = [
      `sessionId=${sessionId}`,
      `uid=${req.uid}`,
      `packId=${req.packId}`,
      `amountMAD=${req.amountMAD}`,
      `ref=${req.artisanRefCode}`,
      `exp=${expiresAtIso}`,
    ].join('&');
    const sig = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(canonical)
      .digest('hex');

    const url = new URL(this.checkoutBaseUrl);
    url.searchParams.set('provider', this.providerName);
    url.searchParams.set('sessionId', sessionId);
    url.searchParams.set('uid', req.uid);
    url.searchParams.set('packId', req.packId);
    url.searchParams.set('amountMAD', String(req.amountMAD));
    url.searchParams.set('artisanRefCode', req.artisanRefCode);
    if (req.returnUrl) {
      url.searchParams.set('returnUrl', req.returnUrl);
    }
    if (req.cancelUrl) {
      url.searchParams.set('cancelUrl', req.cancelUrl);
    }
    url.searchParams.set('exp', expiresAtIso);
    url.searchParams.set('sig', sig);

    return {
      provider: this.providerName,
      sessionId,
      checkoutUrl: url.toString(),
      expiresAtIso,
    };
  }

  verifyWebhookSignature(rawPayload: string, signatureHeader: string): boolean {
    if (!rawPayload || !signatureHeader) return false;
    const expectedHex = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawPayload)
      .digest('hex');
    return timingSafeHexEqual(expectedHex, signatureHeader);
  }
}

export function resolvePaymentGatewayAdapter(
  env: Record<string, string | undefined> = process.env
): PaymentGatewayAdapter {
  const providerRaw = (env.PSP_PROVIDER || 'payzone').trim().toLowerCase() as SupportedMoroccanPspProvider;
  const checkoutBaseUrl = (env.PSP_CHECKOUT_BASE_URL || '').trim();
  const webhookSecret = (env.PSP_WEBHOOK_SECRET || '').trim();

  if (
    !VALID_PSP_PROVIDERS.has(providerRaw) ||
    !checkoutBaseUrl.startsWith('https://') ||
    webhookSecret.length < 16
  ) {
    return new StubPaymentGatewayAdapter();
  }

  try {
    return new HostedMoroccanPspAdapter({
      providerName: providerRaw,
      checkoutBaseUrl,
      webhookSecret,
    });
  } catch {
    return new StubPaymentGatewayAdapter();
  }
}

export function parsePspWebhookEvent(rawBody: string): ParsedPspWebhookEvent | null {
  try {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const sessionId = typeof parsed.sessionId === 'string' ? parsed.sessionId.trim() : '';
    const uid = typeof parsed.uid === 'string' ? parsed.uid.trim() : '';
    const packId = parsed.packId;
    const amountMAD = Number(parsed.amountMAD);
    const status = parsed.status;
    if (
      !sessionId ||
      !uid ||
      (packId !== 'depart' && packId !== 'artisan' && packId !== 'equipe') ||
      !Number.isFinite(amountMAD) ||
      amountMAD <= 0 ||
      (status !== 'paid' && status !== 'failed' && status !== 'cancelled')
    ) {
      return null;
    }
    return {
      sessionId,
      uid,
      packId,
      amountMAD: Math.round(amountMAD),
      ...(Number.isFinite(Number(parsed.creditsToGrant)) && Number(parsed.creditsToGrant) > 0
        ? { creditsToGrant: Math.round(Number(parsed.creditsToGrant)) }
        : {}),
      ...(typeof parsed.providerRef === 'string' && parsed.providerRef.trim()
        ? { providerRef: parsed.providerRef.trim().slice(0, 80) }
        : {}),
      status,
    };
  } catch {
    return null;
  }
}
