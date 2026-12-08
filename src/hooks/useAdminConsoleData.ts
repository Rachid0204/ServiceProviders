import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { MAX_LEAD_UNLOCKS, generateArtisanRefCode } from '../config/pricing';
import {
  getDefaultSystemConfigBundle,
  normalizeAdminRole,
  parseIsoMs,
} from '../utils/adminDashboardHelpers';
import type { AdminSubscriptionPlan } from '../utils/adminSubscriptionScope';
import {
  adjustProviderWalletApi,
  approveCinVerificationApi,
  approveTopupApi,
  fetchAdminSessionMe,
  patchAdminUserStatusApi,
  refundLeadApi,
  rejectCinVerificationApi,
  rejectTopupApi,
  updateSystemConfigSectionApi,
} from '../services/adminApi';
import type {
  AdminAuditLogRecord,
  AdminRole,
  AdminSupportTicket,
  AdminUserStatusPatchPayload,
  SystemConfigBundle,
  SystemConfigSectionId,
} from '../types/admin';
import type {
  LeadPrivateContact,
  LeadRecord,
  LeadStatus,
  ProviderWallet,
  TopupMethod,
  TopupPackId,
  TopupRequest,
  TopupStatus,
  WalletLedgerEntry,
  WalletLedgerType,
} from '../types/wallet';
import type {
  DisputeRecord,
  JobUrgency,
  MoroccanCity,
  ProviderKycDocumentRecord,
  ServiceCategory,
  TimeSlot,
  UserProfileRecord,
  VettedProvider,
} from '../utils/marketplace';

function toIsoString(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    try {
      return (ts as Timestamp).toDate().toISOString();
    } catch {
      // fallback
    }
  }
  return typeof ts === 'string' && ts ? ts : '';
}

export interface AdminConsoleToast {
  fr: string;
  ar: string;
  variant?: 'success' | 'error';
}

export interface AdminProviderExtended extends VettedProvider {
  cinStatus?: 'pending' | 'verified' | 'rejected' | 'not_submitted';
  cinRejectionReason?: string;
  cinRejectionNote?: string;
  ofpptVerified?: boolean;
}

export interface AdminUserExtended extends UserProfileRecord {
  suspensionReason?: string;
  createdAtIso?: string;
}

export function useAdminConsoleData(params: {
  enabled: boolean;
  isLiveAdmin: boolean;
  firebaseUser: User | null;
  users: UserProfileRecord[];
  providers: VettedProvider[];
  kycDocuments: ProviderKycDocumentRecord[];
  disputes: DisputeRecord[];
  topupRequests: TopupRequest[];
  subscriptionPlan?: AdminSubscriptionPlan;
}) {
  const { enabled, isLiveAdmin, firebaseUser, subscriptionPlan } = params;

  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [roleResolved, setRoleResolved] = useState<boolean>(false);
  const [wallets, setWallets] = useState<ProviderWallet[]>([]);
  const [walletLedger, setWalletLedger] = useState<WalletLedgerEntry[]>([]);
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [systemConfig, setSystemConfig] = useState<SystemConfigBundle>(() =>
    getDefaultSystemConfigBundle()
  );
  const [providerMetaByUid, setProviderMetaByUid] = useState<
    Map<
      string,
      {
        cinStatus?: 'pending' | 'verified' | 'rejected' | 'not_submitted';
        cinRejectionReason?: string;
        cinRejectionNote?: string;
        ofpptVerified?: boolean;
      }
    >
  >(() => new Map());
  const [consoleToast, setConsoleToast] = useState<AdminConsoleToast | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: AdminConsoleToast) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setConsoleToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setConsoleToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Resolve verified RBAC AdminRole (super_admin | ops | finance) fail-closed from token claim / server / admins doc
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser) {
      setAdminRole(null);
      setRoleResolved(false);
      return;
    }
    let cancelled = false;
    setRoleResolved(false);
    (async () => {
      try {
        const tokenRes = await firebaseUser.getIdTokenResult();
        if (cancelled) return;
        const claimRole =
          normalizeAdminRole(tokenRes.claims?.adminRole) ||
          (tokenRes.claims?.admin === true ? 'super_admin' : null);
        if (claimRole) {
          setAdminRole(claimRole);
          setRoleResolved(true);
          return;
        }
      } catch {
        // continue
      }
      try {
        const me = await fetchAdminSessionMe(firebaseUser);
        if (!cancelled) {
          const serverRole = normalizeAdminRole(me.role);
          if (serverRole) {
            setAdminRole(serverRole);
            setRoleResolved(true);
            return;
          }
        }
      } catch {
        // continue to Firestore fallback
      }
      try {
        const snap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        if (!cancelled && snap.exists()) {
          const data = snap.data() || {};
          const role =
            normalizeAdminRole(data.adminRole) || normalizeAdminRole(data.role) || 'super_admin';
          setAdminRole(role);
          setRoleResolved(true);
          return;
        }
      } catch {
        // fail closed
      }
      if (!cancelled) {
        setAdminRole(null);
        setRoleResolved(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, isLiveAdmin, firebaseUser]);

  const subscribeWallets = subscriptionPlan ? subscriptionPlan.providerWallets.enabled : true;
  const walletsLimit = subscriptionPlan ? subscriptionPlan.providerWallets.limit : 300;
  const subscribeLedger = subscriptionPlan ? subscriptionPlan.walletLedger.enabled : true;
  const ledgerLimit = subscriptionPlan ? subscriptionPlan.walletLedger.limit : 250;
  const subscribeLeads = subscriptionPlan ? subscriptionPlan.leads.enabled : true;
  const leadsLimit = subscriptionPlan ? subscriptionPlan.leads.limit : 250;
  const subscribeProvidersMeta = subscriptionPlan ? subscriptionPlan.providersMeta.enabled : true;
  const providersMetaLimit = subscriptionPlan ? subscriptionPlan.providersMeta.limit : 300;
  const subscribeAuditLogs = subscriptionPlan ? subscriptionPlan.auditLogs.enabled : true;
  const auditLogsLimit = subscriptionPlan ? subscriptionPlan.auditLogs.limit : 200;
  const subscribeSystemConfig = subscriptionPlan ? subscriptionPlan.systemConfig.enabled : true;

  // Scoped listener 1: provider_wallets
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser || !subscribeWallets) {
      setWallets([]);
      return;
    }

    const unsubWallets = onSnapshot(
      query(collection(db, 'provider_wallets'), orderBy('updatedAt', 'desc'), limit(walletsLimit)),
      (snap) => {
        setWallets(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: d.id,
              balance: Number(data.balance ?? 0),
              artisanRefCode: String(data.artisanRefCode || generateArtisanRefCode(d.id)),
              welcomeBonusClaimed: Boolean(data.welcomeBonusClaimed),
              totalPurchasedMAD: Number(data.totalPurchasedMAD ?? 0),
              proPassExpiresAtIso: data.proPassExpiresAt ? toIsoString(data.proPassExpiresAt) : null,
              priorityNeighborhoods: Array.isArray(data.priorityNeighborhoods)
                ? data.priorityNeighborhoods.filter((x): x is string => typeof x === 'string')
                : undefined,
              updatedAtIso: toIsoString(data.updatedAt),
            };
          })
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'provider_wallets')
    );

    return () => {
      unsubWallets();
    };
  }, [enabled, isLiveAdmin, firebaseUser, subscribeWallets, walletsLimit]);

  // Scoped listener 2: wallet_ledger
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser || !subscribeLedger) {
      setWalletLedger([]);
      return;
    }

    const unsubLedger = onSnapshot(
      query(collection(db, 'wallet_ledger'), orderBy('createdAt', 'desc'), limit(ledgerLimit)),
      (snap) => {
        setWalletLedger(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              uid: String(data.uid || ''),
              type: (data.type as WalletLedgerType) || 'lead_unlock',
              amount: Number(data.amount ?? 0),
              referenceId: String(data.referenceId || ''),
              idempotencyKey: String(data.idempotencyKey || d.id),
              note: String(data.note || ''),
              createdAtIso: toIsoString(data.createdAt),
            };
          })
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'wallet_ledger')
    );

    return () => {
      unsubLedger();
    };
  }, [enabled, isLiveAdmin, firebaseUser, subscribeLedger, ledgerLimit]);

  // Scoped listener 3: leads
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser || !subscribeLeads) {
      setLeads([]);
      return;
    }

    const unsubLeads = onSnapshot(
      query(collection(db, 'leads'), orderBy('createdAt', 'desc'), limit(leadsLimit)),
      (snap) => {
        const list: LeadRecord[] = snap.docs.map((d) => {
          const data = d.data();
          const unlockedBy = Array.isArray(data.unlockedBy)
            ? data.unlockedBy.filter((x): x is string => typeof x === 'string')
            : [];
          const unlockedAtByUid: Record<string, string> = {};
          if (data.unlockedAtByUid && typeof data.unlockedAtByUid === 'object') {
            for (const [k, v] of Object.entries(data.unlockedAtByUid as Record<string, unknown>)) {
              if (typeof v === 'string') unlockedAtByUid[k] = v;
            }
          }
          return {
            id: d.id,
            clientId: String(data.clientId || ''),
            jobRef: String(data.jobRef || d.id.slice(0, 8).toUpperCase()),
            title: String(data.title || ''),
            trade: (data.trade as ServiceCategory) || 'Plomberie',
            city: (data.city as MoroccanCity) || 'Casablanca',
            neighborhood: String(data.neighborhood || ''),
            description: String(data.description || ''),
            photos: Array.isArray(data.photos)
              ? data.photos.filter((x): x is string => typeof x === 'string').slice(0, 3)
              : [],
            budgetMad: Number(data.budgetMad ?? 0),
            urgency:
              data.urgency === 'urgent' || data.urgency === 'this_week' || data.urgency === 'flexible'
                ? (data.urgency as JobUrgency)
                : 'this_week',
            preferredDate: String(data.preferredDate || ''),
            preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
            creditCost: Math.max(1, Math.min(5, Number(data.creditCost ?? 1))),
            unlockedCount: Number(data.unlockedCount ?? unlockedBy.length),
            maxUnlocks: Number(data.maxUnlocks ?? MAX_LEAD_UNLOCKS),
            unlockedBy,
            unlockedAtByUid,
            unreachableFlags: Array.isArray(data.unreachableFlags)
              ? data.unreachableFlags.filter((x): x is string => typeof x === 'string')
              : [],
            refundedUids: Array.isArray(data.refundedUids)
              ? data.refundedUids.filter((x): x is string => typeof x === 'string')
              : [],
            status: (data.status as LeadStatus) || 'open',
            clientPhoneVerified: Boolean(data.clientPhoneVerified),
            createdAtIso: toIsoString(data.createdAt),
            updatedAtIso: toIsoString(data.updatedAt),
          };
        });
        list.sort((a, b) => parseIsoMs(b.createdAtIso) - parseIsoMs(a.createdAtIso));
        setLeads(list);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'leads')
    );

    return () => {
      unsubLeads();
    };
  }, [enabled, isLiveAdmin, firebaseUser, subscribeLeads, leadsLimit]);

  // Scoped listener 4: providers metadata (CIN status / OFPPT flags)
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser || !subscribeProvidersMeta) {
      setProviderMetaByUid(new Map());
      return;
    }

    const unsubProvidersMeta = onSnapshot(
      query(collection(db, 'providers'), orderBy('createdAt', 'desc'), limit(providersMetaLimit)),
      (snap) => {
        const nextMap = new Map<
          string,
          {
            cinStatus?: 'pending' | 'verified' | 'rejected' | 'not_submitted';
            cinRejectionReason?: string;
            cinRejectionNote?: string;
            ofpptVerified?: boolean;
          }
        >();
        for (const d of snap.docs) {
          const data = d.data();
          nextMap.set(d.id, {
            cinStatus:
              data.cinStatus === 'pending' ||
              data.cinStatus === 'verified' ||
              data.cinStatus === 'rejected' ||
              data.cinStatus === 'not_submitted'
                ? data.cinStatus
                : data.verifiedBadge
                ? 'verified'
                : 'pending',
            cinRejectionReason:
              typeof data.cinRejectionReason === 'string' ? data.cinRejectionReason : undefined,
            cinRejectionNote:
              typeof data.cinRejectionNote === 'string' ? data.cinRejectionNote : undefined,
            ofpptVerified: Boolean(data.ofpptVerified),
          });
        }
        setProviderMetaByUid(nextMap);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'providers')
    );

    return () => {
      unsubProvidersMeta();
    };
  }, [enabled, isLiveAdmin, firebaseUser, subscribeProvidersMeta, providersMetaLimit]);

  // Scoped listener 5: admin_audit_logs
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser || !subscribeAuditLogs) {
      setAuditLogs([]);
      return;
    }

    const unsubAuditLogs = onSnapshot(
      query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(auditLogsLimit)),
      (snap) => {
        setAuditLogs(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              adminUid: String(data.adminUid || ''),
              adminEmail: String(data.adminEmail || ''),
              adminRole: normalizeAdminRole(data.adminRole) || undefined,
              actionType: String(data.actionType || ''),
              targetCollection: String(data.targetCollection || ''),
              targetId: String(data.targetId || ''),
              beforeState:
                data.beforeState && typeof data.beforeState === 'object'
                  ? (data.beforeState as Record<string, unknown>)
                  : null,
              afterState:
                data.afterState && typeof data.afterState === 'object'
                  ? (data.afterState as Record<string, unknown>)
                  : null,
              reason: String(data.reason || ''),
              createdAtIso: toIsoString(data.createdAt),
            };
          })
        );
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'admin_audit_logs')
    );

    return () => {
      unsubAuditLogs();
    };
  }, [enabled, isLiveAdmin, firebaseUser, subscribeAuditLogs, auditLogsLimit]);

  // Scoped listener 6: system_config
  useEffect(() => {
    if (!enabled || !isLiveAdmin || !firebaseUser || !subscribeSystemConfig) {
      return;
    }

    const unsubConfig = onSnapshot(
      collection(db, 'system_config'),
      (snap) => {
        const defaults = getDefaultSystemConfigBundle();
        const next: SystemConfigBundle = {
          pricing: { ...defaults.pricing },
          topup_instructions: { ...defaults.topup_instructions },
          catalog: { ...defaults.catalog },
          feature_flags: { ...defaults.feature_flags },
        };
        for (const d of snap.docs) {
          const data = d.data() as DocumentData;
          if (d.id === 'pricing') {
            next.pricing = {
              ...next.pricing,
              ...data,
              updatedAtIso: toIsoString(data.updatedAt),
            };
          } else if (d.id === 'topup_instructions') {
            next.topup_instructions = {
              ...next.topup_instructions,
              ...data,
              updatedAtIso: toIsoString(data.updatedAt),
            };
          } else if (d.id === 'catalog') {
            next.catalog = {
              ...next.catalog,
              ...data,
              updatedAtIso: toIsoString(data.updatedAt),
            };
          } else if (d.id === 'feature_flags') {
            next.feature_flags = {
              ...next.feature_flags,
              ...data,
              updatedAtIso: toIsoString(data.updatedAt),
            };
          }
        }
        setSystemConfig(next);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'system_config')
    );

    return () => {
      unsubConfig();
    };
  }, [enabled, isLiveAdmin, firebaseUser, subscribeSystemConfig]);

  const walletsByUid = useMemo(() => {
    const map = new Map<string, ProviderWallet>();
    for (const w of wallets) map.set(w.uid, w);
    return map;
  }, [wallets]);

  const enrichedProviders = useMemo<AdminProviderExtended[]>(() => {
    return params.providers.map((p) => {
      const meta = providerMetaByUid.get(p.uid);
      return {
        ...p,
        cinStatus: meta?.cinStatus ?? (p.verifiedBadge ? 'verified' : 'pending'),
        cinRejectionReason: meta?.cinRejectionReason,
        cinRejectionNote: meta?.cinRejectionNote,
        ofpptVerified: meta?.ofpptVerified ?? false,
      };
    });
  }, [params.providers, providerMetaByUid]);

  const supportTickets = useMemo<AdminSupportTicket[]>(() => {
    const userByUid = new Map(params.users.map((u) => [u.uid, u]));
    return params.disputes.map((d) => {
      const reporter = userByUid.get(d.openedByUid);
      const statusNormalized: AdminSupportTicket['status'] =
        d.status === 'resolved' || d.status === 'closed'
          ? 'resolved'
          : d.status === 'under_review'
          ? 'in_progress'
          : 'open';
      return {
        id: d.id,
        source: 'disputes',
        bookingId: d.bookingId,
        bookingRef: d.bookingRef,
        reporterId: d.openedByUid,
        reporterName: reporter?.fullName || d.openedByUid.slice(0, 10),
        reporterRole: d.openedByRole,
        clientId: d.clientId,
        providerId: d.providerId,
        category: d.reason,
        description: d.description,
        status: statusNormalized,
        adminNotes: d.resolutionSummary,
        createdAtIso: d.createdAtIso,
        updatedAtIso: d.updatedAtIso,
      };
    });
  }, [params.disputes, params.users]);

  const fetchLeadPrivateContact = useCallback(
    async (leadId: string): Promise<LeadPrivateContact | null> => {
      if (!isLiveAdmin) return null;
      try {
        const snap = await getDoc(doc(db, 'leads', leadId, 'private', 'contact'));
        if (!snap.exists()) return null;
        const data = snap.data();
        return {
          clientId: String(data.clientId || ''),
          clientName: String(data.clientName || 'Client'),
          clientPhone: String(data.clientPhone || ''),
          clientWhatsapp: String(data.clientWhatsapp || data.clientPhone || ''),
          exactAddress: typeof data.exactAddress === 'string' ? data.exactAddress : undefined,
          updatedAtIso: toIsoString(data.updatedAt),
        };
      } catch (err) {
        reportFirestoreError(err, OperationType.GET, `leads/${leadId}/private/contact`);
        return null;
      }
    },
    [isLiveAdmin]
  );

  // Action wrappers calling atomic /api/admin/* backend endpoints
  const approveCin = useCallback(
    async (providerUid: string, options?: { ofpptVerified?: boolean; reason?: string }) => {
      setIsBusy(true);
      try {
        const res = await approveCinVerificationApi(firebaseUser, providerUid, options);
        showToast({
          fr: res.welcomeBonusGranted
            ? `CIN approuvée + Pack Découverte (+${res.creditsGranted} crédits) crédité !`
            : 'CIN approuvée avec succès.',
          ar: res.welcomeBonusGranted
            ? `تمت المصادقة على البطاقة الوطنية ومنح باقة الترحيب (+${res.creditsGranted} رصيد)!`
            : 'تمت المصادقة على البطاقة الوطنية بنجاح.',
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur lors de la validation CIN.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const rejectCin = useCallback(
    async (providerUid: string, rejectionReason: string, rejectionNote?: string) => {
      setIsBusy(true);
      try {
        const res = await rejectCinVerificationApi(firebaseUser, providerUid, {
          rejectionReason,
          rejectionNote,
        });
        showToast({
          fr: `Dossier CIN rejeté (${rejectionReason}).`,
          ar: `تم رفض ملف البطاقة الوطنية (${rejectionReason}).`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur lors du rejet CIN.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const approveTopup = useCallback(
    async (req: TopupRequest) => {
      setIsBusy(true);
      try {
        const res = await approveTopupApi(
          firebaseUser,
          req.id,
          `Validation recharge ${req.packId} (${req.amountMAD} DH — ${req.method})`
        );
        showToast({
          fr: `+${res.creditsGranted} crédits accordés à ${req.artisanRefCode} (Nouveau solde : ${res.newBalance ?? '—'} cr).`,
          ar: `تم شحن +${res.creditsGranted} رصيد لـ ${req.artisanRefCode}.`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Impossible de créditer ce compte.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const rejectTopup = useCallback(
    async (req: TopupRequest, reason: string) => {
      setIsBusy(true);
      try {
        const res = await rejectTopupApi(firebaseUser, req.id, reason);
        showToast({
          fr: `Demande de recharge ${req.artisanRefCode} rejetée.`,
          ar: `تم رفض طلب الشحن ${req.artisanRefCode}.`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Impossible de rejeter cette demande.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const adjustWallet = useCallback(
    async (providerUid: string, delta: number, reason: string) => {
      setIsBusy(true);
      try {
        const res = await adjustProviderWalletApi(firebaseUser, providerUid, { delta, reason });
        showToast({
          fr: `Ajustement ${delta > 0 ? `+${delta}` : delta} cr appliqué (${res.artisanRefCode} → ${res.newBalance} cr).`,
          ar: `تم تعديل الرصيد (${delta > 0 ? `+${delta}` : delta}) بنجاح.`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Échec de l’ajustement manuel.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const refundLead = useCallback(
    async (leadId: string, reason?: string) => {
      setIsBusy(true);
      try {
        const res = await refundLeadApi(firebaseUser, leadId, { reason });
        showToast({
          fr: `Lead clôturé : ${res.totalCreditsRefunded} crédits remboursés à ${res.refundedProviderUids.length} Maâlem(s).`,
          ar: `تم إغلاق الطلب واسترجاع ${res.totalCreditsRefunded} رصيد.`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Impossible de rembourser ce lead.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const patchUserStatus = useCallback(
    async (targetUid: string, patch: AdminUserStatusPatchPayload) => {
      setIsBusy(true);
      try {
        const res = await patchAdminUserStatusApi(firebaseUser, targetUid, patch);
        showToast({
          fr: 'Mise à jour enregistrée et tracée dans le journal d’audit.',
          ar: 'تم حفظ التحديث وتسجيله في سجل التدقيق.',
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Échec de la mise à jour utilisateur.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const saveConfigSection = useCallback(
    async (section: SystemConfigSectionId, data: Record<string, unknown>, reason?: string) => {
      setIsBusy(true);
      try {
        const res = await updateSystemConfigSectionApi(firebaseUser, section, data, reason);
        showToast({
          fr: `Configuration "${section}" enregistrée avec succès.`,
          ar: `تم حفظ إعدادات "${section}" بنجاح.`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Échec de la sauvegarde de la configuration.';
        showToast({ fr: msg, ar: msg, variant: 'error' });
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [firebaseUser, showToast]
  );

  const updateSupportTicketStatus = useCallback(
    async (ticket: AdminSupportTicket, nextStatus: 'open' | 'in_progress' | 'resolved', adminNotes: string) => {
      if (!isLiveAdmin || !firebaseUser) return;
      setIsBusy(true);
      try {
        const mappedDisputeStatus =
          nextStatus === 'resolved' ? 'resolved' : nextStatus === 'in_progress' ? 'under_review' : 'open';
        await updateDoc(doc(db, 'disputes', ticket.id), {
          status: mappedDisputeStatus,
          resolutionSummary: adminNotes.trim().slice(0, 600),
          ...(nextStatus === 'resolved' ? { resolvedByUid: firebaseUser.uid } : {}),
          updatedAt: serverTimestamp(),
        });

        const logId = `audit_${Date.now()}_support_${ticket.id.slice(0, 20)}`;
        await setDoc(doc(db, 'admin_audit_logs', logId), {
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email || 'admin@moul-lkhedma.ma',
          ...(adminRole ? { adminRole } : {}),
          actionType: 'support_ticket_updated',
          targetCollection: 'disputes',
          targetId: ticket.id,
          beforeState: { status: ticket.status },
          afterState: { status: nextStatus, adminNotes: adminNotes.trim().slice(0, 200) },
          reason: adminNotes.trim().slice(0, 260) || `Statut ticket → ${nextStatus}`,
          createdAt: serverTimestamp(),
        });

        showToast({
          fr: `Ticket #${ticket.bookingRef || ticket.id.slice(0, 8)} passé à ${nextStatus}.`,
          ar: `تم تحديث التذكرة إلى ${nextStatus}.`,
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `disputes/${ticket.id}`);
        showToast({
          fr: 'Impossible de mettre à jour le ticket.',
          ar: 'تعذر تحديث التذكرة.',
          variant: 'error',
        });
      } finally {
        setIsBusy(false);
      }
    },
    [adminRole, firebaseUser, isLiveAdmin, showToast]
  );

  return {
    adminRole,
    roleResolved,
    isBusy,
    consoleToast,
    wallets,
    walletsByUid,
    walletLedger,
    leads,
    enrichedProviders,
    supportTickets,
    auditLogs,
    systemConfig,
    fetchLeadPrivateContact,
    approveCin,
    rejectCin,
    approveTopup,
    rejectTopup,
    adjustWallet,
    refundLead,
    patchUserStatus,
    saveConfigSection,
    updateSupportTicketStatus,
  };
}
