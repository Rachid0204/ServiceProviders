import type { JobUrgency, LanguageCode } from '../utils/marketplace.ts';
import type {
  CreditPackDefinition,
  LeadTierId,
  PaymentGatewayAdapter,
  PaymentGatewayCheckoutRequest,
  PaymentGatewayCheckoutSession,
  TopupMethod,
  TopupPackId,
} from '../types/wallet.ts';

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

export interface DynamicLeadCostConfig {
  smallRepairMaxMad?: number;
  smallRepairCredits?: number;
  standardCredits?: number;
  urgentLowMaxMad?: number;
  urgentLowCredits?: number;
  urgentHighCredits?: number;
  largeProjectMinMad?: number;
  largeProjectCredits?: number;
}

export interface DynamicPricingConfigInput {
  packs?: ReadonlyArray<{
    id?: string;
    priceMad?: number;
    credits?: number;
    popular?: boolean;
  }>;
  welcomeBonusCredits?: number;
  maxLeadUnlocks?: number;
  proPassMonthlyPriceMad?: number;
  proPassMonthlyCredits?: number;
  leadCosts?: DynamicLeadCostConfig | null;
}

export interface TopupInstructionsConfig {
  bankName: string;
  beneficiaryName: string;
  rib: string;
  cashplusBeneficiary: string;
  wafacashBeneficiary: string;
  supportWhatsAppPhone: string;
}

/**
 * Unconfigured safe defaults for Stage 1 payment instructions.
 * Live values MUST come from Firestore `system_config/topup_instructions` —
 * never hardcode a fake RIB or placeholder +212600000000 phone number.
 */
export const STAGE1_PAYMENT_INSTRUCTIONS = {
  bankName: '',
  beneficiaryName: '',
  rib: '',
  cashplusBeneficiary: '',
  wafacashBeneficiary: '',
  defaultSupportWhatsAppPhone: '',
} as const;

export const DEFAULT_TOPUP_INSTRUCTIONS: TopupInstructionsConfig = {
  bankName: STAGE1_PAYMENT_INSTRUCTIONS.bankName,
  beneficiaryName: STAGE1_PAYMENT_INSTRUCTIONS.beneficiaryName,
  rib: STAGE1_PAYMENT_INSTRUCTIONS.rib,
  cashplusBeneficiary: STAGE1_PAYMENT_INSTRUCTIONS.cashplusBeneficiary,
  wafacashBeneficiary: STAGE1_PAYMENT_INSTRUCTIONS.wafacashBeneficiary,
  supportWhatsAppPhone: STAGE1_PAYMENT_INSTRUCTIONS.defaultSupportWhatsAppPhone,
};

export function resolveDynamicCreditPacks(
  pricingConfig?: DynamicPricingConfigInput | null
): CreditPackDefinition[] {
  const rawPacks = Array.isArray(pricingConfig?.packs) ? pricingConfig.packs : [];
  if (rawPacks.length === 0) {
    return CREDIT_PACKS.map((p) => ({ ...p }));
  }

  const byId = new Map<TopupPackId, CreditPackDefinition>();
  for (const fallback of CREDIT_PACKS) {
    byId.set(fallback.id, { ...fallback });
  }
  for (const item of rawPacks) {
    if (
      item &&
      (item.id === 'depart' || item.id === 'artisan' || item.id === 'equipe') &&
      typeof item.priceMad === 'number' &&
      Number.isFinite(item.priceMad) &&
      item.priceMad >= 20 &&
      item.priceMad <= 10000 &&
      typeof item.credits === 'number' &&
      Number.isFinite(item.credits) &&
      item.credits >= 1 &&
      item.credits <= 500
    ) {
      byId.set(item.id, {
        id: item.id,
        priceMad: Math.round(item.priceMad),
        credits: Math.round(item.credits),
        ...(typeof item.popular === 'boolean'
          ? { popular: item.popular }
          : byId.get(item.id)?.popular
          ? { popular: true }
          : {}),
      });
    }
  }
  return ['depart', 'artisan', 'equipe'].map((id) => byId.get(id as TopupPackId)!);
}

export function getCreditPackById(
  packId: string,
  pricingConfig?: DynamicPricingConfigInput | null
): CreditPackDefinition | undefined {
  return resolveDynamicCreditPacks(pricingConfig).find((pack) => pack.id === packId);
}

export function resolveWelcomeBonusCredits(
  pricingConfig?: DynamicPricingConfigInput | null
): number {
  const raw = pricingConfig?.welcomeBonusCredits;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 100) {
    return Math.round(raw);
  }
  return WELCOME_BONUS_CREDITS;
}

export function resolveMaxLeadUnlocks(
  pricingConfig?: DynamicPricingConfigInput | null
): number {
  const raw = pricingConfig?.maxLeadUnlocks;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1 && raw <= 5) {
    return Math.round(raw);
  }
  return MAX_LEAD_UNLOCKS;
}

export function computePricePerCreditMad(pack: CreditPackDefinition): number {
  if (pack.credits <= 0) return 0;
  return Math.round((pack.priceMad / pack.credits) * 100) / 100;
}

/**
 * Dynamic lead unlock cost calculation (respects `system_config/pricing.leadCosts` when present):
 * - Large Project (est. 2,000+ DH): 5 credits
 * - Urgent "SOS 24h" Lead: 2 credits (<= 599 DH) or 3 credits (600–1,999 DH)
 * - Small Repair / Diagnostic (est. <= 300 DH): 1 credit
 * - Standard Intervention (est. 301–1,999 DH): 2 credits
 */
export function computeLeadCreditCost(params: {
  budgetMad: number;
  urgency: JobUrgency;
  leadCosts?: DynamicLeadCostConfig | null;
}): number {
  const budget = Math.max(0, Math.round(Number(params.budgetMad) || 0));
  const cfg = params.leadCosts;
  const clampCredit = (val: unknown, fallback: number): number => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n) : fallback;
  };
  const largeProjectMinMad =
    typeof cfg?.largeProjectMinMad === 'number' && cfg.largeProjectMinMad > 0
      ? Math.round(cfg.largeProjectMinMad)
      : 2000;
  const smallRepairMaxMad =
    typeof cfg?.smallRepairMaxMad === 'number' && cfg.smallRepairMaxMad > 0
      ? Math.round(cfg.smallRepairMaxMad)
      : 300;
  const urgentLowMaxMad =
    typeof cfg?.urgentLowMaxMad === 'number' && cfg.urgentLowMaxMad > 0
      ? Math.round(cfg.urgentLowMaxMad)
      : 599;

  if (budget >= largeProjectMinMad) {
    return clampCredit(cfg?.largeProjectCredits, 5);
  }
  if (params.urgency === 'urgent') {
    return budget > urgentLowMaxMad
      ? clampCredit(cfg?.urgentHighCredits, 3)
      : clampCredit(cfg?.urgentLowCredits, 2);
  }
  if (budget <= smallRepairMaxMad) {
    return clampCredit(cfg?.smallRepairCredits, 1);
  }
  return clampCredit(cfg?.standardCredits, 2);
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
  const digits = (phone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('212') && digits.length >= 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `212${digits.slice(1)}`;
  return digits.length >= 8 ? digits : '';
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
  const digits = normalizeWhatsAppDigits(params.supportPhone || '');
  if (!digits) return '';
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
