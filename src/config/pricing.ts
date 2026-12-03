import type { JobUrgency, LanguageCode } from '../utils/marketplace';
import type {
  CreditPackDefinition,
  LeadTierId,
  PaymentGatewayAdapter,
  PaymentGatewayCheckoutRequest,
  PaymentGatewayCheckoutSession,
  TopupMethod,
  TopupPackId,
} from '../types/wallet';

export const WELCOME_BONUS_CREDITS = 3;
export const MAX_LEAD_UNLOCKS = 3;
export const UNREACHABLE_FLAG_WINDOW_HOURS = 12;
export const UNREACHABLE_REFUND_THRESHOLD = 2;

export const CREDIT_PACKS: readonly CreditPackDefinition[] = [
  {
    id: 'depart',
    priceMad: 100,
    credits: 10,
  },
  {
    id: 'artisan',
    priceMad: 250,
    credits: 30,
    popular: true,
  },
  {
    id: 'equipe',
    priceMad: 500,
    credits: 70,
  },
] as const;

export const PRO_PASS_CONFIG = {
  /** Feature flag for Phase 2 Maâlem Pro Pass rollout */
  enabled: false,
  priceMad: 199,
  monthlyCredits: 15,
  earlyAccessMinutes: 5,
  maxPriorityNeighborhoods: 2,
} as const;

export const STAGE1_PAYMENT_INSTRUCTIONS = {
  bankName: 'CIH Bank / Attijariwafa Bank',
  beneficiaryName: "Moul L'Khedma Services SARL",
  rib: '230 780 0112233445566778 90',
  cashplusBeneficiary: "MOUL L'KHEDMA — RECHARGE CRÉDITS",
  wafacashBeneficiary: "MOUL L'KHEDMA — RECHARGE CRÉDITS",
  defaultSupportWhatsAppPhone: '+212600000000',
} as const;

export function getCreditPackById(packId: string): CreditPackDefinition | undefined {
  return CREDIT_PACKS.find((pack) => pack.id === packId);
}

export function computePricePerCreditMad(pack: CreditPackDefinition): number {
  if (pack.credits <= 0) return 0;
  return Math.round((pack.priceMad / pack.credits) * 100) / 100;
}

/**
 * Dynamic lead unlock cost calculation:
 * - Large Project (est. 2,000+ DH): 5 credits
 * - Urgent "SOS 24h" Lead: 2 credits (<= 599 DH) or 3 credits (600–1,999 DH)
 * - Small Repair / Diagnostic (est. <= 300 DH): 1 credit
 * - Standard Intervention (est. 301–1,999 DH): 2 credits
 */
export function computeLeadCreditCost(params: {
  budgetMad: number;
  urgency: JobUrgency;
}): number {
  const budget = Math.max(0, Math.round(Number(params.budgetMad) || 0));
  if (budget >= 2000) return 5;
  if (params.urgency === 'urgent') {
    return budget >= 600 ? 3 : 2;
  }
  if (budget <= 300) return 1;
  return 2;
}

export function resolveLeadTierId(params: {
  budgetMad: number;
  urgency: JobUrgency;
}): LeadTierId {
  const budget = Math.max(0, Math.round(Number(params.budgetMad) || 0));
  if (budget >= 2000) return 'large_project';
  if (params.urgency === 'urgent') return 'urgent_sos';
  if (budget <= 300) return 'small_repair';
  return 'standard';
}

/**
 * Generates a deterministic short Moroccan transfer reference code (e.g., MK-4082)
 * from a provider UID so bank transfers, CashPlus, and Wafacash receipts reconcile cleanly.
 */
export function generateArtisanRefCode(uid: string): string {
  const normalized = (uid || 'MAALEM').trim();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = hash >>> 0;
  const numericPart = String(1000 + (unsigned % 9000));
  const suffixChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const checkChar = suffixChars[(unsigned >>> 13) % suffixChars.length];
  return `MK-${numericPart}${checkChar}`;
}

export function isValidArtisanRefCodeFormat(code: string): boolean {
  return /^MK-[A-Z0-9]{4,8}$/.test(code);
}

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('212')) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `212${digits.slice(1)}`;
  return digits || '212600000000';
}

export function buildTopupReceiptWhatsAppUrl(params: {
  supportPhone?: string;
  artisanRefCode: string;
  packId: TopupPackId;
  amountMAD: number;
  creditsToGrant: number;
  method: TopupMethod;
  lang: LanguageCode;
}): string {
  const digits = normalizeWhatsAppDigits(
    params.supportPhone || STAGE1_PAYMENT_INSTRUCTIONS.defaultSupportWhatsAppPhone
  );
  const methodFr =
    params.method === 'virement'
      ? 'Virement bancaire'
      : params.method === 'cashplus'
      ? 'CashPlus'
      : 'Wafacash';
  const methodAr =
    params.method === 'virement'
      ? 'تحويل بنكي'
      : params.method === 'cashplus'
      ? 'كاش بلوس'
      : 'وفاكاش';

  const message =
    params.lang === 'ar'
      ? `السلام عليكم، قمت بشحن رصيد معلم (باقة ${params.creditsToGrant} رصيد — ${params.amountMAD} درهم) عبر ${methodAr}.\nالرمز المرجعي: ${params.artisanRefCode}\nسأرسل لكم صورة وصل الدفع هنا.`
      : `Bonjour Moul L'Khedma, j'ai effectué une recharge de ${params.creditsToGrant} crédits (${params.amountMAD} DH) via ${methodFr}.\nCode référence Maâlem : ${params.artisanRefCode}\nVoici mon reçu de paiement.`;

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function isUnreachableFlagWindowOpen(
  unlockedAtIso: string | undefined,
  nowMs = Date.now()
): boolean {
  if (!unlockedAtIso) return false;
  const parsedMs = Date.parse(unlockedAtIso);
  if (Number.isNaN(parsedMs)) return false;
  const elapsedMs = nowMs - parsedMs;
  return elapsedMs >= 0 && elapsedMs <= UNREACHABLE_FLAG_WINDOW_HOURS * 60 * 60 * 1000;
}

export function isProPassActive(
  proPassExpiresAtIso: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!proPassExpiresAtIso) return false;
  const expMs = Date.parse(proPassExpiresAtIso);
  return !Number.isNaN(expMs) && expMs > nowMs;
}

/**
 * Phase 2 Maâlem Pro Pass helper: Urgent 24h leads grant a 5-minute priority window
 * to Pro Pass holders when `PRO_PASS_CONFIG.enabled` is turned on.
 */
export function canAccessUrgentLeadNow(params: {
  urgency: JobUrgency;
  createdAtIso: string;
  proPassExpiresAtIso: string | null | undefined;
  proPassFeatureEnabled?: boolean;
  nowMs?: number;
}): boolean {
  const enabled = params.proPassFeatureEnabled ?? PRO_PASS_CONFIG.enabled;
  if (!enabled || params.urgency !== 'urgent') return true;
  const nowMs = params.nowMs ?? Date.now();
  if (isProPassActive(params.proPassExpiresAtIso, nowMs)) return true;
  const createdMs = Date.parse(params.createdAtIso);
  if (Number.isNaN(createdMs)) return true;
  return nowMs - createdMs >= PRO_PASS_CONFIG.earlyAccessMinutes * 60 * 1000;
}

/**
 * Stage 2 Payment Gateway Adapter stub (Payzone / YouCan Pay / ChariPay / CMI).
 * Disabled in Stage 1 (cash-friendly manual top-ups); swap with live PSP implementation in Stage 2.
 */
export class StubPaymentGatewayAdapter implements PaymentGatewayAdapter {
  readonly providerName = 'stub' as const;
  readonly isEnabled = false;

  async createCheckoutSession(
    req: PaymentGatewayCheckoutRequest
  ): Promise<PaymentGatewayCheckoutSession> {
    throw new Error(
      `Stage 2 online card checkout is disabled (${req.packId} / ${req.amountMAD} MAD). Use Virement, CashPlus, or Wafacash.`
    );
  }

  verifyWebhookSignature(_rawPayload: string, _signatureHeader: string): boolean {
    return false;
  }
}
