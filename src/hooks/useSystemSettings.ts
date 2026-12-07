import { useState, useEffect, useCallback } from 'react';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type SystemSettingsRecord,
} from '../utils/systemSettings';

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

/**
 * Subscribes to Firestore `system_config` (`topup_instructions` & `feature_flags`) when
 * authenticated so support WhatsApp, CMI gateway toggle, and commission policies stay
 * unified across the marketplace and Admin Console.
 */
export function useSystemSettings(
  firebaseUser: User | null,
  authReady: boolean,
  canReadTopupInstructions = true
) {
  const [systemSettings, setSystemSettings] = useState<SystemSettingsRecord>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_SYSTEM_SETTINGS, ...(JSON.parse(raw) as SystemSettingsRecord) };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SYSTEM_SETTINGS;
  });

  useEffect(() => {
    if (!authReady || !firebaseUser) return;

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

    const unsubTopupConfig = canReadTopupInstructions
      ? onSnapshot(
          doc(db, 'system_config', 'topup_instructions'),
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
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
                typeof data.supportWhatsAppPhone === 'string'
                  ? data.supportWhatsAppPhone
                  : prev.supportWhatsAppPhone,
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
          updatedAtIso: formatSettingsTimestamp(data.updatedAt),
        }));
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, 'system_config/feature_flags');
      }
    );

    return () => {
      unsubTopupConfig();
      unsubFeatureFlags();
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
