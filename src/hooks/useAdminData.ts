import { useState, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
  setDoc,
  serverTimestamp,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase.ts';
import {
  DEFAULT_ADMIN_EMAIL_PLACEHOLDER,
  computeAdminAnalytics,
  type AdminActionType,
  type AdminTargetCollection,
  type SystemSettingsRecord,
} from '../utils/adminMetrics.ts';
import { hasAdminCustomClaim, isVerifiedAuthUser } from '../utils/authHelpers.ts';
import { parseQuoteAgreementSnapshot } from '../utils/devisExpress.ts';
import { validateOptionalSupportWhatsAppPhone } from '../utils/systemSettings.ts';
import type {
  BookingRecord,
  BookingStatus,
  MoroccanCity,
  PaymentMethod,
  PaymentStatus,
  ServiceCategory,
  TimeSlot,
  UserProfileRecord,
  VettedProvider,
} from '../utils/marketplace.ts';
import type { ProviderOverride } from './useProviders.ts';
import type { AdminBookingPatch } from './useBookings.ts';

function formatTimestamp(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    try {
      const d = (ts as Timestamp).toDate();
      return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
    } catch {
      // fallback below
    }
  }
  const now = new Date();
  return `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
}

function mapAdminFirestoreBooking(id: string, data: DocumentData): BookingRecord {
  const paymentMethod: PaymentMethod =
    data.paymentMethod === 'cmi_escrow' ? 'cmi_escrow' : 'cash_on_completion';
  const paymentStatus: PaymentStatus =
    data.paymentStatus === 'paid' ||
    data.paymentStatus === 'escrow_held' ||
    data.paymentStatus === 'unpaid_cod' ||
    data.paymentStatus === 'refunded' ||
    data.paymentStatus === 'disputed_split'
      ? data.paymentStatus
      : paymentMethod === 'cmi_escrow'
      ? 'escrow_held'
      : 'unpaid_cod';

  return {
    id,
    bookingRef: String(data.bookingRef || id.slice(0, 8).toUpperCase()),
    clientId: String(data.clientId || ''),
    clientName: String(data.clientName || 'Client'),
    clientPhone: String(data.clientPhone || ''),
    providerId: String(data.providerId || ''),
    providerName: String(data.providerName || 'Maâlem'),
    providerPhone: String(data.providerPhone || ''),
    category: (data.category as ServiceCategory) || 'Plomberie',
    serviceType: String(data.serviceType || data.category || 'Intervention'),
    city: (data.city as MoroccanCity) || 'Casablanca',
    neighborhood: String(data.neighborhood || 'Centre'),
    addressPin: String(data.addressPin || data.neighborhood || ''),
    description: String(data.description || ''),
    problemPhotoUrl: data.problemPhotoUrl ? String(data.problemPhotoUrl) : undefined,
    preferredDate: String(data.preferredDate || ''),
    preferredTimeSlot: (data.preferredTimeSlot as TimeSlot) || '09:00 - 12:00',
    paymentMethod,
    paymentStatus,
    estimatedMad: Number(data.estimatedMad || 0),
    providerPayoutMad:
      typeof data.providerPayoutMad === 'number' ? data.providerPayoutMad : undefined,
    platformFeeMad:
      typeof data.platformFeeMad === 'number' ? data.platformFeeMad : undefined,
    refundedClientMad:
      typeof data.refundedClientMad === 'number' ? data.refundedClientMad : undefined,
    status: (data.status as BookingStatus) || 'pending',
    ...(parseQuoteAgreementSnapshot(data.quoteAgreement)
      ? { quoteAgreement: parseQuoteAgreementSnapshot(data.quoteAgreement) }
      : {}),
    cancellationReason: data.cancellationReason ? String(data.cancellationReason) : undefined,
    cancelledBy:
      data.cancelledBy === 'client' ||
      data.cancelledBy === 'provider' ||
      data.cancelledBy === 'admin'
        ? data.cancelledBy
        : undefined,
    rescheduleNote: data.rescheduleNote ? String(data.rescheduleNote) : undefined,
    reviewRating: data.reviewRating ? Number(data.reviewRating) : undefined,
    reviewComment: data.reviewComment ? String(data.reviewComment) : undefined,
    createdAtIso: formatTimestamp(data.createdAt).slice(0, 10),
  };
}

export interface AdminToastMessage {
  fr: string;
  ar: string;
  variant?: 'success' | 'error';
}

/**
 * Lean Admin session & module-scoped collection reader (`users` and `bookings` only attach
 * when requested by the active AdminModuleId). All privileged mutations now route through
 * atomic server-side Admin APIs in `useAdminConsoleData`.
 */
export function useAdminData(params: {
  enabled: boolean;
  firebaseUser: User | null;
  authReady: boolean;
  allProviders?: VettedProvider[];
  firestoreProviders: VettedProvider[];
  bookings: BookingRecord[];
  systemSettings: SystemSettingsRecord;
  onUpdateLocalSettings: (next: SystemSettingsRecord) => void;
  onApplyProviderOverride?: (providerId: string, patch: ProviderOverride) => void;
  onRemoveProviderReview?: (
    providerId: string,
    reviewId: string,
    recalculated?: { ratingAvg: number; reviewCount: number }
  ) => void;
  onApplyBookingPatch?: (bookingId: string, patch: AdminBookingPatch) => void;
  subscribeUsers?: boolean;
  usersLimit?: number;
  subscribeBookings?: boolean;
  bookingsLimit?: number;
}) {
  const {
    enabled,
    firebaseUser,
    authReady,
    firestoreProviders,
    bookings,
    systemSettings,
    onUpdateLocalSettings,
    subscribeUsers = true,
    usersLimit = 300,
    subscribeBookings = true,
    bookingsLimit = 300,
  } = params;

  const [isLiveAdmin, setIsLiveAdmin] = useState<boolean>(false);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState<boolean>(true);
  const [liveUsers, setLiveUsers] = useState<UserProfileRecord[]>([]);
  const [liveBookings, setLiveBookings] = useState<BookingRecord[]>([]);
  const [isLoadingAdmin, setIsLoadingAdmin] = useState<boolean>(false);
  const [adminToast, setAdminToast] = useState<AdminToastMessage | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Resolve verified Admin privileges without hardcoding personal admin email in client JS:
  // 1) Signed Firebase ID token custom claim (`admin: true`) — zero Firestore reads
  // 2) `/admins/{uid}` document lookup — allowed by rules for any verified user (zero Denies)
  // 3) When actively visiting `/admin`, probe `admin_audit_logs` (limit 1)
  useEffect(() => {
    if (!authReady) {
      setIsCheckingAdmin(true);
      return;
    }
    if (!firebaseUser || !isVerifiedAuthUser(firebaseUser)) {
      setIsLiveAdmin(false);
      setIsCheckingAdmin(false);
      return;
    }

    let cancelled = false;
    setIsCheckingAdmin(true);

    (async () => {
      try {
        const tokenResult = await firebaseUser.getIdTokenResult();
        if (cancelled) return;
        if (hasAdminCustomClaim(tokenResult.claims)) {
          setIsLiveAdmin(true);
          setIsCheckingAdmin(false);
          return;
        }
      } catch {
        // Continue to Firestore /admins/{uid} lookup
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        if (cancelled) return;
        if (adminSnap.exists()) {
          setIsLiveAdmin(true);
          setIsCheckingAdmin(false);
          return;
        }
      } catch {
        // Continue
      }

      if (enabled) {
        try {
          await getDocs(query(collection(db, 'admin_audit_logs'), limit(1)));
          if (!cancelled) {
            setIsLiveAdmin(true);
            setIsCheckingAdmin(false);
          }
          return;
        } catch {
          // Not authorized as admin
        }
      }

      if (!cancelled) {
        setIsLiveAdmin(false);
        setIsCheckingAdmin(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, enabled]);

  // Scoped real-time `users` listener — attached ONLY for modules that need user CRM/search
  useEffect(() => {
    if (!enabled || !authReady || !isLiveAdmin || !subscribeUsers) {
      setLiveUsers([]);
      setIsLoadingAdmin(false);
      return;
    }

    setIsLoadingAdmin(true);
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(usersLimit)),
      (snap) => {
        const list: UserProfileRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: d.id,
            role:
              data.role === 'provider'
                ? 'provider'
                : data.role === 'both'
                ? 'both'
                : 'client',
            fullName: String(data.fullName || 'Utilisateur'),
            phone: String(data.phone || ''),
            city: (data.city as MoroccanCity) || 'Casablanca',
            neighborhood: String(data.neighborhood || 'Centre'),
            languagePref: data.languagePref === 'ar' ? 'ar' : 'fr',
            verifiedBadge: Boolean(data.verifiedBadge),
            specialty: data.specialty as ServiceCategory | 'none' | undefined,
            hourlyRateMad: typeof data.hourlyRateMad === 'number' ? data.hourlyRateMad : undefined,
            bio: data.bio ? String(data.bio) : undefined,
            accountStatus: data.accountStatus === 'suspended' ? 'suspended' : 'active',
          };
        });
        setLiveUsers(list);
        setIsLoadingAdmin(false);
      },
      (err) => {
        setIsLoadingAdmin(false);
        reportFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    return () => {
      unsubUsers();
    };
  }, [enabled, authReady, isLiveAdmin, subscribeUsers, usersLimit]);

  // Scoped real-time `bookings` listener — attached ONLY on modules inspecting user/booking history
  useEffect(() => {
    if (!enabled || !authReady || !isLiveAdmin || !subscribeBookings) {
      setLiveBookings([]);
      return;
    }

    const unsubBookings = onSnapshot(
      query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(bookingsLimit)),
      (snap) => {
        setLiveBookings(snap.docs.map((d) => mapAdminFirestoreBooking(d.id, d.data())));
      },
      (err) => {
        reportFirestoreError(err, OperationType.LIST, 'bookings');
      }
    );

    return () => {
      unsubBookings();
    };
  }, [enabled, authReady, isLiveAdmin, subscribeBookings, bookingsLimit]);

  const showToast = (msg: AdminToastMessage) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setAdminToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setAdminToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const appendAuditLog = async (
    actionType: AdminActionType,
    targetCollection: AdminTargetCollection,
    targetId: string,
    summary: string
  ) => {
    if (!isLiveAdmin || !firebaseUser) return;
    const logId = `audit_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const safeReason = summary.slice(0, 295) || actionType;
    try {
      await setDoc(doc(db, 'admin_audit_logs', logId), {
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || DEFAULT_ADMIN_EMAIL_PLACEHOLDER,
        actionType,
        targetCollection,
        targetId,
        beforeState: null,
        afterState: { summary: safeReason },
        reason: safeReason,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.CREATE, `admin_audit_logs/${logId}`);
    }
  };

  const adminProviders = useMemo(
    () => (isLiveAdmin ? firestoreProviders : []),
    [isLiveAdmin, firestoreProviders]
  );

  const adminBookings = useMemo(
    () => (isLiveAdmin ? liveBookings : bookings),
    [isLiveAdmin, liveBookings, bookings]
  );

  const adminUsers = useMemo(
    () => (isLiveAdmin ? liveUsers : []),
    [isLiveAdmin, liveUsers]
  );

  const analytics = useMemo(
    () =>
      computeAdminAnalytics(
        adminProviders,
        adminBookings,
        adminUsers,
        systemSettings.platformFeePct
      ),
    [adminProviders, adminBookings, adminUsers, systemSettings.platformFeePct]
  );

  // Persist validated System Settings to Firestore system_config/topup_instructions
  const saveSystemSettings = async (patch: Partial<SystemSettingsRecord>) => {
    if (!isLiveAdmin || !firebaseUser) return;
    const rawSupportPhone =
      patch.supportWhatsAppPhone !== undefined
        ? patch.supportWhatsAppPhone
        : systemSettings.supportWhatsAppPhone;
    const phoneCheck = validateOptionalSupportWhatsAppPhone(rawSupportPhone);
    if (!phoneCheck.valid) {
      showToast({
        fr: 'Numéro WhatsApp support invalide (laissez vide ou utilisez le format marocain +212).',
        ar: 'رقم واتساب الدعم غير صالح (اتركه فارغاً أو استخدم الصيغة المغربية +212).',
        variant: 'error',
      });
      return;
    }

    const now = new Date();
    const updatedAtIso = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
    const nextSettings: SystemSettingsRecord = {
      ...systemSettings,
      ...patch,
      platformFeePct: Math.max(
        0,
        Math.min(50, Math.round(patch.platformFeePct ?? systemSettings.platformFeePct))
      ),
      minWithdrawalMad: Math.max(
        50,
        Math.min(20000, Math.round(patch.minWithdrawalMad ?? systemSettings.minWithdrawalMad))
      ),
      cmiEscrowEnabled: Boolean(patch.cmiEscrowEnabled ?? systemSettings.cmiEscrowEnabled),
      supportWhatsAppPhone: phoneCheck.normalized,
      updatedByEmail: firebaseUser.email || DEFAULT_ADMIN_EMAIL_PLACEHOLDER,
      updatedAtIso,
    };

    try {
      await setDoc(
        doc(db, 'system_config', 'topup_instructions'),
        {
          platformFeePct: nextSettings.platformFeePct,
          minWithdrawalMad: nextSettings.minWithdrawalMad,
          autoRefundOnProviderCancel: nextSettings.autoRefundOnProviderCancel,
          requireKycForEscrowPayout: nextSettings.requireKycForEscrowPayout,
          cmiEscrowEnabled: nextSettings.cmiEscrowEnabled,
          supportWhatsAppPhone: nextSettings.supportWhatsAppPhone,
          updatedByEmail: nextSettings.updatedByEmail,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      onUpdateLocalSettings(nextSettings);

      await appendAuditLog(
        'settings_updated',
        'system_config',
        'topup_instructions',
        `Paramètres système enregistrés : Commission ${nextSettings.platformFeePct}%, Retrait min ${nextSettings.minWithdrawalMad} DH`
      );

      showToast({
        fr: `Paramètres système sauvegardés (Commission ${nextSettings.platformFeePct}%)`,
        ar: `تم حفظ إعدادات النظام بنجاح (العمولة ${nextSettings.platformFeePct}%)`,
      });
    } catch (err) {
      reportFirestoreError(err, OperationType.WRITE, 'system_config/topup_instructions');
      showToast({
        fr: 'Erreur Firestore lors de la sauvegarde des paramètres.',
        ar: 'تعذر حفظ إعدادات النظام.',
        variant: 'error',
      });
    }
  };

  return {
    isLiveAdmin,
    isCheckingAdmin,
    isLoadingAdmin,
    adminToast,
    adminProviders,
    adminBookings,
    adminUsers,
    systemSettings,
    analytics,
    saveSystemSettings,
  };
}
