import { useState, useEffect, useCallback } from 'react';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase.ts';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type SystemSettingsRecord,
} from '../utils/systemSettings.ts';
import {
  resolveDynamicCreditPacks,
  resolveMaxLeadUnlocks,
  resolveWelcomeBonusCredits,
  type DynamicLeadCostConfig,
} from '../config/pricing.ts';
import type { CatalogSystemConfig } from '../types/admin.ts';

const SETTINGS_STORAGE_KEY = 'moul_lkhedma_system_settings';

function formatSettingsTimestamp(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    try {
      const d = (ts as Timestamp).toDate();
      return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
    } catch {
      // fallback
    }
  }
  return DEFAULT_SYSTEM_SETTINGS.updatedAtIso;
}

function hydrateStoredSettings(): SystemSettingsRecord {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SystemSettingsRecord>;
      return {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...parsed,
        topupInstructions: {
          ...DEFAULT_SYSTEM_SETTINGS.topupInstructions,
          ...(parsed.topupInstructions || {}),
        },
        pricing: {
          ...DEFAULT_SYSTEM_SETTINGS.pricing,
          ...(parsed.pricing || {}),
        },
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SYSTEM_SETTINGS;
}

/**
 * Subscribes to Firestore `system_config` (`pricing`, `feature_flags`, and when authorized
 * `topup_instructions`) so bank RIB, beneficiary names, support WhatsApp, credit packs,
 * and feature flags stay live across the marketplace, wallet, and Admin Console.
 */
export function useSystemSettings(
  firebaseUser: User | null,
  authReady: boolean,
  canReadTopupInstructions = true
) {
  const [systemSettings, setSystemSettings] = useState<SystemSettingsRecord>(hydrateStoredSettings);

  useEffect(() => {
    if (!authReady) return;

    const persistNext = (updater: (prev: SystemSettingsRecord) => SystemSettingsRecord) => {
      setSystemSettings((prev) => {
        const next = updater(prev);
        try {
          localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    };

    const unsubPricing = onSnapshot(
      doc(db, 'system_config', 'pricing'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const leadCosts =
          data.leadCosts && typeof data.leadCosts === 'object'
            ? (data.leadCosts as DynamicLeadCostConfig)
            : undefined;
        persistNext((prev) => ({
          ...prev,
          pricing: {
            packs: resolveDynamicCreditPacks({
              packs: Array.isArray(data.packs) ? data.packs : undefined,
            }),
            welcomeBonusCredits: resolveWelcomeBonusCredits({
              welcomeBonusCredits:
                typeof data.welcomeBonusCredits === 'number'
                  ? data.welcomeBonusCredits
                  : prev.pricing.welcomeBonusCredits,
            }),
            maxLeadUnlocks: resolveMaxLeadUnlocks({
              maxLeadUnlocks:
                typeof data.maxLeadUnlocks === 'number'
                  ? data.maxLeadUnlocks
                  : prev.pricing.maxLeadUnlocks,
            }),
            proPassMonthlyPriceMad:
              typeof data.proPassMonthlyPriceMad === 'number'
                ? Math.round(data.proPassMonthlyPriceMad)
                : prev.pricing.proPassMonthlyPriceMad,
            proPassMonthlyCredits:
              typeof data.proPassMonthlyCredits === 'number'
                ? Math.round(data.proPassMonthlyCredits)
                : prev.pricing.proPassMonthlyCredits,
            leadCosts: leadCosts ?? prev.pricing.leadCosts,
          },
          updatedAtIso: formatSettingsTimestamp(data.updatedAt),
        }));
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, 'system_config/pricing');
      }
    );

    const unsubFeatureFlags = onSnapshot(
      doc(db, 'system_config', 'feature_flags'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        persistNext((prev) => ({
          ...prev,
          cmiEscrowEnabled:
            typeof data.enableAutomatedCardGateway === 'boolean'
              ? data.enableAutomatedCardGateway
              : prev.cmiEscrowEnabled,
          enableAutomatedCardGateway:
            typeof data.enableAutomatedCardGateway === 'boolean'
              ? data.enableAutomatedCardGateway
              : prev.enableAutomatedCardGateway,
          publicProviderCountThreshold:
            typeof data.publicProviderCountThreshold === 'number' &&
            Number.isFinite(data.publicProviderCountThreshold)
              ? Math.max(0, Math.round(data.publicProviderCountThreshold))
              : prev.publicProviderCountThreshold,
          requireClientPhoneOtp:
            typeof data.requireClientPhoneOtp === 'boolean'
              ? data.requireClientPhoneOtp
              : prev.requireClientPhoneOtp,
          enableProPass:
            typeof data.enableProPass === 'boolean' ? data.enableProPass : prev.enableProPass,
          updatedAtIso: formatSettingsTimestamp(data.updatedAt),
        }));
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, 'system_config/feature_flags');
      }
    );

    const unsubCatalog = onSnapshot(
      doc(db, 'system_config', 'catalog'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (Array.isArray(data.trades) && Array.isArray(data.cities)) {
          persistNext((prev) => ({
            ...prev,
            catalog: {
              trades: data.trades as CatalogSystemConfig['trades'],
              cities: data.cities as CatalogSystemConfig['cities'],
              updatedAtIso: formatSettingsTimestamp(data.updatedAt),
              updatedByEmail:
                typeof data.updatedByEmail === 'string'
                  ? data.updatedByEmail
                  : prev.updatedByEmail,
            },
          }));
        }
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, 'system_config/catalog');
      }
    );

    const unsubTopupConfig =
      firebaseUser && canReadTopupInstructions
        ? onSnapshot(
            doc(db, 'system_config', 'topup_instructions'),
            (snap) => {
              if (!snap.exists()) return;
              const data = snap.data();
              const nextSupportPhone =
                typeof data.supportWhatsAppPhone === 'string'
                  ? data.supportWhatsAppPhone.trim()
                  : undefined;
              persistNext((prev) => ({
                ...prev,
                platformFeePct:
                  typeof data.platformFeePct === 'number'
                    ? Math.round(data.platformFeePct)
                    : prev.platformFeePct,
                minWithdrawalMad:
                  typeof data.minWithdrawalMad === 'number'
                    ? Math.round(data.minWithdrawalMad)
                    : prev.minWithdrawalMad,
                autoRefundOnProviderCancel:
                  typeof data.autoRefundOnProviderCancel === 'boolean'
                    ? data.autoRefundOnProviderCancel
                    : prev.autoRefundOnProviderCancel,
                requireKycForEscrowPayout:
                  typeof data.requireKycForEscrowPayout === 'boolean'
                    ? data.requireKycForEscrowPayout
                    : prev.requireKycForEscrowPayout,
                cmiEscrowEnabled:
                  typeof data.cmiEscrowEnabled === 'boolean'
                    ? data.cmiEscrowEnabled
                    : prev.cmiEscrowEnabled,
                supportWhatsAppPhone:
                  nextSupportPhone !== undefined ? nextSupportPhone : prev.supportWhatsAppPhone,
                topupInstructions: {
                  bankName:
                    typeof data.bankName === 'string'
                      ? data.bankName.trim()
                      : prev.topupInstructions.bankName,
                  beneficiaryName:
                    typeof data.beneficiaryName === 'string'
                      ? data.beneficiaryName.trim()
                      : prev.topupInstructions.beneficiaryName,
                  rib:
                    typeof data.rib === 'string' ? data.rib.trim() : prev.topupInstructions.rib,
                  cashplusBeneficiary:
                    typeof data.cashplusBeneficiary === 'string'
                      ? data.cashplusBeneficiary.trim()
                      : prev.topupInstructions.cashplusBeneficiary,
                  wafacashBeneficiary:
                    typeof data.wafacashBeneficiary === 'string'
                      ? data.wafacashBeneficiary.trim()
                      : prev.topupInstructions.wafacashBeneficiary,
                  supportWhatsAppPhone:
                    nextSupportPhone !== undefined
                      ? nextSupportPhone
                      : prev.topupInstructions.supportWhatsAppPhone,
                },
                updatedByEmail:
                  typeof data.updatedByEmail === 'string' && data.updatedByEmail
                    ? data.updatedByEmail
                    : prev.updatedByEmail,
                updatedAtIso: formatSettingsTimestamp(data.updatedAt),
              }));
            },
            (err) => {
              reportFirestoreError(err, OperationType.GET, 'system_config/topup_instructions');
            }
          )
        : () => {};

    return () => {
      unsubPricing();
      unsubFeatureFlags();
      unsubCatalog();
      unsubTopupConfig();
    };
  }, [authReady, firebaseUser, canReadTopupInstructions]);

  const updateLocalSettings = useCallback((next: SystemSettingsRecord) => {
    setSystemSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  return { systemSettings, updateLocalSettings };
}
