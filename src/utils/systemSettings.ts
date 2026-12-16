import {
  CREDIT_PACKS,
  DEFAULT_TOPUP_INSTRUCTIONS,
  MAX_LEAD_UNLOCKS,
  PRO_PASS_CONFIG,
  WELCOME_BONUS_CREDITS,
  type DynamicPricingConfigInput,
  type TopupInstructionsConfig,
} from '../config/pricing.ts';
import { isValidMoroccanPhone, normalizeMoroccanPhone } from './marketplace.ts';
import type { CatalogSystemConfig } from '../types/admin.ts';

export const DEFAULT_ADMIN_EMAIL_PLACEHOLDER = 'admin@moul-lkhedma.ma';

export interface SystemSettingsRecord {
  platformFeePct: number;
  minWithdrawalMad: number;
  autoRefundOnProviderCancel: boolean;
  requireKycForEscrowPayout: boolean;
  cmiEscrowEnabled: boolean;
  supportWhatsAppPhone: string;
  topupInstructions: TopupInstructionsConfig;
  pricing: DynamicPricingConfigInput;
  requireClientPhoneOtp: boolean;
  enableProPass: boolean;
  enableAutomatedCardGateway: boolean;
  publicProviderCountThreshold: number;
  catalog: CatalogSystemConfig | null;
  updatedByEmail: string;
  updatedAtIso: string;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettingsRecord = {
  platformFeePct: 0,
  minWithdrawalMad: 200,
  autoRefundOnProviderCancel: true,
  requireKycForEscrowPayout: true,
  cmiEscrowEnabled: false,
  supportWhatsAppPhone: '',
  topupInstructions: { ...DEFAULT_TOPUP_INSTRUCTIONS },
  pricing: {
    packs: CREDIT_PACKS.map((p) => ({ ...p })),
    welcomeBonusCredits: WELCOME_BONUS_CREDITS,
    maxLeadUnlocks: MAX_LEAD_UNLOCKS,
    proPassMonthlyPriceMad: PRO_PASS_CONFIG.priceMad,
    proPassMonthlyCredits: PRO_PASS_CONFIG.monthlyCredits,
  },
  requireClientPhoneOtp: false,
  enableProPass: PRO_PASS_CONFIG.enabled,
  enableAutomatedCardGateway: false,
  publicProviderCountThreshold: 100,
  catalog: null,
  updatedByEmail: DEFAULT_ADMIN_EMAIL_PLACEHOLDER,
  updatedAtIso: '2026-11-18 09:00',
};

/**
 * Validates and normalizes an optional Moroccan support WhatsApp number.
 * Empty or whitespace-only values normalize to `''` (disabling WhatsApp support CTAs).
 * Non-empty values must normalize to strict `+212[5-7]XXXXXXXX` format.
 */
export function validateOptionalSupportWhatsAppPhone(raw: string): {
  valid: boolean;
  normalized: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  const normalized = normalizeMoroccanPhone(trimmed);
  if (!isValidMoroccanPhone(normalized)) {
    return { valid: false, normalized };
  }
  return { valid: true, normalized };
}
