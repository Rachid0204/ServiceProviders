import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, reportFirestoreError, OperationType } from '../firebase.ts';
import { MAX_LEAD_UNLOCKS } from '../config/pricing.ts';
import type {
  LeadRecord,
  LeadRefundResult,
  LeadStatus,
  TopupDecisionResult,
  TopupMethod,
  TopupPackId,
  TopupRequest,
  TopupStatus,
  WelcomeBonusResult,
} from '../types/wallet.ts';
import type {
  JobUrgency,
  MoroccanCity,
  ServiceCategory,
  TimeSlot,
} from '../utils/marketplace.ts';

function formatIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    try {
      return (ts as Timestamp).toDate().toISOString();
    } catch {
      // fallback
    }
  }
  return typeof ts === 'string' && ts ? ts : new Date().toISOString();
}

function mapAdminTopup(id: string, data: DocumentData): TopupRequest {
  return {
    id,
    uid: String(data.uid || ''),
    artisanRefCode: String(data.artisanRefCode || ''),
    providerName: typeof data.providerName === 'string' ? data.providerName : undefined,
    packId: (data.packId as TopupPackId) || 'depart',
    amountMAD: Number(data.amountMAD ?? 0),
    creditsToGrant: Number(data.creditsToGrant ?? 0),
    method: (data.method as TopupMethod) || 'virement',
    receiptUrl: typeof data.receiptUrl === 'string' ? data.receiptUrl : null,
    status: (data.status as TopupStatus) || 'pending',
    rejectionReason: typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
    createdAtIso: formatIso(data.createdAt),
    reviewedAtIso: data.reviewedAt ? formatIso(data.reviewedAt) : null,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : null,
  };
}

function mapAdminLead(id: string, data: DocumentData): LeadRecord {
  const unlockedBy = Array.isArray(data.unlockedBy)
    ? data.unlockedBy.filter((u): u is string => typeof u === 'string')
    : [];
  const unreachableFlags = Array.isArray(data.unreachableFlags)
    ? data.unreachableFlags.filter((u): u is string => typeof u === 'string')
    : [];
  const refundedUids = Array.isArray(data.refundedUids)
    ? data.refundedUids.filter((u): u is string => typeof u === 'string')
    : [];
  return {
    id,
    clientId: String(data.clientId || ''),
    jobRef: String(data.jobRef || id.slice(0, 8).toUpperCase()),
    title: String(data.title || ''),
    trade: (data.trade as ServiceCategory) || 'Plomberie',
    city: (data.city as MoroccanCity) || 'Casablanca',
    neighborhood: String(data.neighborhood || ''),
    description: String(data.description || ''),
    photos: Array.isArray(data.photos)
      ? data.photos.filter((u): u is string => typeof u === 'string').slice(0, 3)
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
    unreachableFlags,
    refundedUids,
    status: (data.status as LeadStatus) || 'open',
    clientPhoneVerified: Boolean(data.clientPhoneVerified),
    createdAtIso: formatIso(data.createdAt),
    updatedAtIso: formatIso(data.updatedAt),
  };
}

export async function triggerAdminWelcomeBonusApi(
  firebaseUser: User | null,
  providerUid: string
): Promise<WelcomeBonusResult | null> {
  if (!firebaseUser) return null;
  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch(`/api/admin/providers/${encodeURIComponent(providerUid)}/welcome-bonus`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as WelcomeBonusResult;
  } catch {
    return null;
  }
}

export function useAdminWallet(params: {
  isLiveAdmin: boolean;
  firebaseUser: User | null;
  subscribeTopups?: boolean;
  topupsLimit?: number;
  subscribeLeads?: boolean;
  leadsLimit?: number;
}) {
  const {
    isLiveAdmin,
    firebaseUser,
    subscribeTopups = true,
    topupsLimit = 100,
    subscribeLeads = false,
    leadsLimit = 100,
  } = params;
  const [topupRequests, setTopupRequests] = useState<TopupRequest[]>([]);
  const [adminLeads, setAdminLeads] = useState<LeadRecord[]>([]);
  const [walletToast, setWalletToast] = useState<{
    fr: string;
    ar: string;
    variant?: 'success' | 'error';
  } | null>(null);

  const flashToast = useCallback(
    (msg: { fr: string; ar: string; variant?: 'success' | 'error' }) => {
      setWalletToast(msg);
      setTimeout(() => setWalletToast(null), 4500);
    },
    []
  );

  useEffect(() => {
    if (!isLiveAdmin || !firebaseUser || !subscribeTopups) {
      setTopupRequests([]);
      return;
    }

    const unsubTopups = onSnapshot(
      query(collection(db, 'topup_requests'), orderBy('createdAt', 'desc'), limit(topupsLimit)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapAdminTopup(d.id, d.data()))
          .sort((a, b) => {
            if (a.status === 'pending' && b.status !== 'pending') return -1;
            if (a.status !== 'pending' && b.status === 'pending') return 1;
            return b.createdAtIso.localeCompare(a.createdAtIso);
          });
        setTopupRequests(list);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'topup_requests')
    );

    return () => {
      unsubTopups();
    };
  }, [isLiveAdmin, firebaseUser, subscribeTopups, topupsLimit]);

  useEffect(() => {
    if (!isLiveAdmin || !firebaseUser || !subscribeLeads) {
      setAdminLeads([]);
      return;
    }

    const unsubLeads = onSnapshot(
      query(collection(db, 'leads'), orderBy('createdAt', 'desc'), limit(leadsLimit)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapAdminLead(d.id, d.data()))
          .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
        setAdminLeads(list);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'leads')
    );

    return () => {
      unsubLeads();
    };
  }, [isLiveAdmin, firebaseUser, subscribeLeads, leadsLimit]);

  const refundableLeads = useMemo(
    () =>
      adminLeads.filter((lead) => {
        const hasUnlocks = lead.unlockedBy.length > 0;
        const alreadyFullyRefunded =
          lead.status === 'refunded' ||
          (lead.refundedUids?.length ?? 0) >= lead.unlockedBy.length;
        const isFlaggedOrCancelled =
          lead.status === 'cancelled' || (lead.unreachableFlags?.length ?? 0) > 0;
        return hasUnlocks && !alreadyFullyRefunded && isFlaggedOrCancelled;
      }),
    [adminLeads]
  );

  const approveTopup = useCallback(
    async (req: TopupRequest): Promise<TopupDecisionResult | null> => {
      if (!isLiveAdmin || !firebaseUser) return null;
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch(`/api/admin/topup/${encodeURIComponent(req.id)}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as TopupDecisionResult & { error?: string };
      if (!res.ok) {
        flashToast({
          fr: data.error || 'Impossible de créditer ce compte.',
          ar: data.error || 'تعذر شحن هذا الحساب.',
          variant: 'error',
        });
        throw new Error(data.error || 'Approve failed');
      }
      flashToast({
        fr: `+${req.creditsToGrant} crédits accordés (${req.artisanRefCode})`,
        ar: `تم شحن +${req.creditsToGrant} رصيد بنجاح (${req.artisanRefCode})`,
      });
      return data;
    },
    [isLiveAdmin, firebaseUser, flashToast]
  );

  const rejectTopup = useCallback(
    async (req: TopupRequest, reason?: string): Promise<TopupDecisionResult | null> => {
      if (!isLiveAdmin || !firebaseUser) return null;
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch(`/api/admin/topup/${encodeURIComponent(req.id)}/reject`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason }),
      });
      const data = (await res.json()) as TopupDecisionResult & { error?: string };
      if (!res.ok) {
        flashToast({
          fr: data.error || 'Impossible de rejeter cette demande.',
          ar: data.error || 'تعذر رفض هذا الطلب.',
          variant: 'error',
        });
        throw new Error(data.error || 'Reject failed');
      }
      flashToast({
        fr: `Demande de recharge rejetée (${req.artisanRefCode})`,
        ar: `تم رفض طلب الشحن (${req.artisanRefCode})`,
      });
      return data;
    },
    [isLiveAdmin, firebaseUser, flashToast]
  );

  const refundLead = useCallback(
    async (lead: LeadRecord, reason?: string): Promise<LeadRefundResult | null> => {
      if (!isLiveAdmin || !firebaseUser) return null;
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch(`/api/admin/leads/${encodeURIComponent(lead.id)}/refund`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason }),
      });
      const data = (await res.json()) as LeadRefundResult & { error?: string };
      if (!res.ok) {
        flashToast({
          fr: data.error || 'Impossible de rembourser cette demande.',
          ar: data.error || 'تعذر استرجاع رصيد هذا الطلب.',
          variant: 'error',
        });
        throw new Error(data.error || 'Refund failed');
      }
      flashToast({
        fr: `${data.totalCreditsRefunded} crédits remboursés (#${lead.jobRef})`,
        ar: `تم استرجاع ${data.totalCreditsRefunded} رصيد (#${lead.jobRef})`,
      });
      return data;
    },
    [isLiveAdmin, firebaseUser, flashToast]
  );

  return {
    topupRequests,
    adminLeads,
    refundableLeads,
    walletToast,
    approveTopup,
    rejectTopup,
    refundLead,
  };
}
